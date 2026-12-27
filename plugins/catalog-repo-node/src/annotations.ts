import { isDeepStrictEqual } from 'util';
import {
  CompoundEntityRef,
  DEFAULT_NAMESPACE,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { InputError, NotFoundError } from '@backstage/errors';
import {
  Document,
  isCollection,
  isMap,
  isNode,
  isScalar,
  Pair,
  parseAllDocuments,
  stringify,
  YAMLMap,
} from 'yaml';

const PATH = ['metadata', 'annotations'];

function parse(content: string): Document[] {
  const docs = parseAllDocuments(content);
  if (!Array.isArray(docs)) {
    return [];
  }
  const error = docs.flatMap(doc => doc.errors)[0];
  if (error) {
    throw new InputError(`Not valid YAML: ${error.message}`);
  }
  return docs;
}

const toJs = (docs: Document[]) => docs.map(doc => doc.toJS());

function refOf(raw: any): string | undefined {
  const { kind, metadata } = raw ?? {};
  if (typeof kind !== 'string' || typeof metadata?.name !== 'string') {
    return undefined;
  }
  return stringifyEntityRef({
    kind,
    namespace: metadata.namespace ?? DEFAULT_NAMESPACE,
    name: metadata.name,
  });
}

function findEntity(docs: Document[], ref: string): number {
  const found = docs.flatMap((doc, i) =>
    refOf(doc.toJS()) === ref ? [i] : [],
  );
  if (found.length === 0) {
    throw new NotFoundError(`The file has no entity ${ref}`);
  }
  if (found.length > 1) {
    throw new InputError(`The file has more than one entity ${ref}`);
  }
  return found[0];
}

/** On one line, and quoted if YAML 1.1 or 1.2 would not read a string. */
function scalar(value: string): string {
  return /[\r\n]/.test(value)
    ? JSON.stringify(value)
    : stringify(value, { lineWidth: 0, compat: 'yaml-1.1' }).trimEnd();
}

const pairOf = (map: YAMLMap, key: string) =>
  map.items.find(item => isScalar(item.key) && item.key.value === key) as
    | Pair
    | undefined;

const startOf = (pair: Pair) => (pair.key as any).range[0] as number;

/** Where a node's text ends, without comments after it. */
function endOf(pair: Pair): number {
  let node: any = pair.value;
  if (!isNode(node) || !node.range) {
    return (pair.key as any).range[1];
  }
  while (isCollection(node) && !node.flow && node.items.length) {
    const last: any = node.items[node.items.length - 1];
    if (last.key === undefined) {
      node = last;
    } else {
      return endOf(last);
    }
  }
  return node.range[1];
}

const lineStart = (text: string, at: number) =>
  text.lastIndexOf('\n', at - 1) + 1;

/** The start of the line after `at`, or `at` if a line starts there. */
function nextLine(text: string, at: number): number {
  if (at > 0 && text[at - 1] === '\n') return at;
  const end = text.indexOf('\n', at);
  return end < 0 ? text.length : end + 1;
}

const splice = (text: string, from: number, to: number, insert: string) =>
  text.slice(0, from) + insert + text.slice(to);

/**
 * Change one annotation by editing only its text. Returns undefined when the
 * file is written in a way this doesn't handle, such as `{ name: x }`.
 */
function editText(
  text: string,
  doc: Document,
  key: string,
  value: string | null,
): string | undefined {
  const root = doc.contents;
  if (!isMap(root) || root.flow) return undefined;
  const metadataPair = pairOf(root, 'metadata');
  const metadata = metadataPair?.value;
  if (!metadataPair || !isMap(metadata) || metadata.flow) return undefined;

  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const column = (pair: Pair) => startOf(pair) - lineStart(text, startOf(pair));
  const indent = column(metadata.items[0]);
  const step = indent - column(metadataPair);
  const addLine = (after: number, line: string) => {
    const at = nextLine(text, after);
    const start = at > 0 && text[at - 1] !== '\n' ? eol : '';
    return splice(text, at, at, `${start}${line}${eol}`);
  };
  const line = (spaces: number) =>
    `${' '.repeat(spaces)}${scalar(key)}: ${scalar(value ?? '')}`;

  const annotationsPair = pairOf(metadata, 'annotations');
  if (!annotationsPair) {
    const last = metadata.items[metadata.items.length - 1];
    return addLine(
      endOf(last),
      `${' '.repeat(indent)}annotations:${eol}${line(indent + step)}`,
    );
  }

  const annotations = annotationsPair.value;
  if (isScalar(annotations) && annotations.value === null) {
    // `annotations:` with nothing after it
    return annotations.source
      ? undefined
      : addLine((annotationsPair.key as any).range[1], line(indent + step));
  }
  if (!isMap(annotations)) return undefined;
  if (annotations.flow) {
    if (annotations.items.length) return undefined;
    const [from, to] = annotations.range!;
    const colon = text.slice(0, from).trimEnd().length;
    return splice(text, colon, to, `${eol}${line(indent + step)}`);
  }

  const pair = pairOf(annotations, key);
  if (value === null) {
    const gone = annotations.items.length === 1 ? annotationsPair : pair!;
    return splice(
      text,
      lineStart(text, startOf(gone)),
      nextLine(text, endOf(pair!)),
      '',
    );
  }
  if (!pair) {
    const last = annotations.items[annotations.items.length - 1];
    return addLine(endOf(last), line(column(annotations.items[0])));
  }
  const old = pair.value;
  if (!isScalar(old) || !old.range || old.range[0] === old.range[1]) {
    return undefined;
  }
  const [from, to] = old.range;
  return splice(
    text,
    from,
    to,
    scalar(value) + (text[to - 1] === '\n' ? eol : ''),
  );
}

/** Whether `text` holds exactly these documents. */
function holds(text: string, expected: unknown[]): boolean {
  try {
    return isDeepStrictEqual(toJs(parse(text)), expected);
  } catch {
    return false;
  }
}

function setOne(
  content: string,
  ref: string,
  key: string,
  value: string | null,
): string {
  const docs = parse(content);
  const index = findEntity(docs, ref);
  const doc = docs[index];
  const current = (doc.toJS() as any).metadata.annotations?.[key];
  if (value === null ? current === undefined : current === value) {
    return content;
  }

  const expected: any[] = toJs(docs);
  const { metadata } = expected[index];
  const annotations = { ...metadata.annotations };
  if (value === null) {
    delete annotations[key];
  } else {
    annotations[key] = value;
  }
  if (Object.keys(annotations).length) {
    metadata.annotations = annotations;
  } else {
    delete metadata.annotations;
  }

  const edited = editText(content, doc, key, value);
  if (edited !== undefined && holds(edited, expected)) {
    return edited;
  }

  // An unusual layout. This keeps comments and order, but may change spacing.
  if (value !== null) {
    if (!isMap(doc.getIn(PATH))) {
      doc.setIn(PATH, doc.createNode({}));
    }
    doc.setIn([...PATH, key], value);
  } else if (metadata.annotations) {
    doc.deleteIn([...PATH, key]);
  } else {
    doc.deleteIn(PATH);
  }
  const rewritten = docs.map(d => d.toString({ lineWidth: 0 })).join('');
  if (!holds(rewritten, expected)) {
    throw new InputError(`Could not change the annotations of ${ref}`);
  }
  return rewritten;
}

/**
 * Set annotations on one entity in a YAML file, or remove those set to
 * `null`. Everything else in the file stays as it is: comments, key order,
 * formatting and other entities. Setting what is already there gives back the
 * same text.
 *
 * Throws a `NotFoundError` if the entity isn't in the file, and an
 * `InputError` if the file isn't valid YAML.
 *
 * @public
 */
export function setEntityAnnotations(
  content: string,
  entity: CompoundEntityRef,
  annotations: Record<string, string | null>,
): string {
  const ref = stringifyEntityRef(entity);
  findEntity(parse(content), ref);
  return Object.entries(annotations).reduce(
    (text, [key, value]) => setOne(text, ref, key, value),
    content,
  );
}
