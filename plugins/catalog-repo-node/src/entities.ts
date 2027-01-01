import { isDeepStrictEqual } from 'util';
import {
  CompoundEntityRef,
  DEFAULT_NAMESPACE,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { InputError, NotFoundError } from '@backstage/errors';
import {
  Document,
  isMap,
  isNode,
  isScalar,
  isSeq,
  Node,
  Pair,
  parseAllDocuments,
  ParsedNode,
  visit,
  YAMLMap,
  YAMLSeq,
} from 'yaml';

type JsonObject = Record<string, any>;

// So that what YAML 1.1 would not read as a string, such as a date, is quoted.
const NEW_OPTIONS = { compat: 'yaml-1.1' } as const;

function parse(content: string): Document[] {
  const docs = parseAllDocuments(content);
  if (!Array.isArray(docs)) {
    return [];
  }
  const error = docs.flatMap(doc => doc.errors)[0];
  if (error) {
    // Only the code, as the message quotes the file.
    throw new InputError(`Not valid YAML: ${error.code}`);
  }
  return docs;
}

function refOf(raw: any): string | undefined {
  const { kind, metadata } = raw ?? {};
  if (typeof kind !== 'string' || typeof metadata?.name !== 'string') {
    return undefined;
  }
  return stringifyEntityRef({
    kind,
    namespace: String(metadata.namespace ?? DEFAULT_NAMESPACE),
    name: metadata.name,
  });
}

function indexOf(docs: Document[], entity?: CompoundEntityRef): number {
  if (!entity) {
    if (docs.length !== 1) {
      throw new InputError('The file must have exactly one entity');
    }
    return 0;
  }
  const ref = stringifyEntityRef(entity);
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

/** In the style of the file: whether lists are indented below their key. */
function write(docs: Document[], content: string): string {
  const indentSeq =
    !/^( *)[^\s#-][^\n]*:[ \t]*\r?\n(?:[ \t]*#[^\n]*\n)*\1- /m.test(content);
  const text = docs
    .map(doc => doc.toString({ lineWidth: 0, indentSeq }))
    .join('');
  return content.includes('\r\n') ? text.replace(/\r?\n/g, '\r\n') : text;
}

/** Changes and writes it, if it then says exactly what is expected. */
function writeChecked(
  docs: Document[],
  content: string,
  expected: unknown[],
  edit: () => void = () => {},
) {
  try {
    edit();
    const text = write(docs, content);
    if (
      isDeepStrictEqual(
        parse(text).map(doc => doc.toJS()),
        expected,
      )
    ) {
      return text;
    }
  } catch {
    // Such as when what an alias refers to is gone.
  }
  throw new InputError(
    'The file is written in a way that can only be changed by hand',
  );
}

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * What YAML 1.1 would not read as a string gets quotes. That is only for what is new:
 * a `y` that is there already, as in `{ x: 1, y: 2 }`, stays as someone wrote it.
 */
function quote<T extends Node | Pair>(node: T): T {
  visit(node as Node, {
    Scalar(_, scalar) {
      const { value } = scalar;
      if (
        typeof value === 'string' &&
        /^["']/.test(new Document(value, NEW_OPTIONS).toString())
      ) {
        scalar.type = 'QUOTE_DOUBLE';
      }
    },
  });
  return node;
}

/**
 * A node that says `value`: the old one if it can be changed, so its comments,
 * order and style are kept.
 */
function change(doc: Document, old: unknown, value: unknown): unknown {
  if (isNode(old)) {
    if (isDeepStrictEqual(old.toJS(doc), value)) {
      return old;
    }
    if (isMap(old) && isObject(value)) {
      return changeMap(doc, old, value);
    }
    if (isSeq(old) && Array.isArray(value)) {
      return changeSeq(doc, old, value);
    }
    if (isScalar(old) && !isObject(value) && !Array.isArray(value)) {
      const node = quote(doc.createNode(value)) as unknown as ParsedNode;
      node.comment = old.comment;
      node.commentBefore = old.commentBefore;
      node.spaceBefore = old.spaceBefore;
      if (typeof value === 'string' && String(old.type).startsWith('QUOTE')) {
        (node as any).type = old.type;
      }
      return node;
    }
  }
  return quote(doc.createNode(value) as Node);
}

function changeMap(doc: Document, map: YAMLMap, value: JsonObject) {
  const keyOf = (key: unknown) => String(isScalar(key) ? key.value : key);
  map.items = map.items.filter(({ key }) => Object.hasOwn(value, keyOf(key)));
  for (const pair of map.items) {
    pair.value = change(doc, pair.value, value[keyOf(pair.key)]);
  }
  const existing = new Set(map.items.map(({ key }) => keyOf(key)));
  for (const [key, item] of Object.entries(value)) {
    if (!existing.has(key)) {
      map.items.push(quote(doc.createPair(key, item)));
    }
  }
  if (map.items.length > 0 && map.flow && existing.size === 0) {
    map.flow = false;
  }
  return map;
}

function changeSeq(doc: Document, seq: YAMLSeq, value: unknown[]) {
  const rest = [...seq.items];
  // What is above the first item belongs to that, rather than to the list.
  const [first] = rest;
  if (seq.commentBefore && isNode(first) && !first.commentBefore) {
    first.commentBefore = seq.commentBefore;
    seq.commentBefore = undefined;
  }
  const wasEmpty = rest.length === 0;
  const take = (index: number) =>
    index < 0 ? undefined : rest.splice(index, 1)[0];
  // First those that stay the same, and then the others are changed in order.
  const same = value.map(item =>
    take(
      rest.findIndex(
        node => isNode(node) && isDeepStrictEqual(node.toJS(doc), item),
      ),
    ),
  );
  seq.items = value.map(
    (item, i) => same[i] ?? change(doc, rest.shift(), item),
  );
  if (wasEmpty) {
    seq.flow = false;
  }
  return seq;
}

/**
 * The entity in a YAML file, as it is written there. Undefined if it isn't in
 * the file.
 *
 * Without `entity`, it is the only one in the file, which needn't have a name.
 *
 * Throws an `InputError` if the file isn't valid YAML, or has it twice.
 *
 * @public
 */
export function getEntityFromYaml(
  content: string,
  entity?: CompoundEntityRef,
): JsonObject | undefined {
  const docs = parse(content);
  try {
    return docs[indexOf(docs, entity)].toJS();
  } catch (error) {
    if (error instanceof NotFoundError) {
      return undefined;
    }
    throw error;
  }
}

/**
 * The refs of the entities in a YAML file, in lower case. Leaves out what has no
 * kind or name. Throws an `InputError` if the file isn't valid YAML.
 *
 * @public
 */
export function getEntityRefsFromYaml(content: string): CompoundEntityRef[] {
  return parse(content).flatMap(doc => {
    const ref = refOf(doc.toJS());
    return ref ? [parseEntityRef(ref)] : [];
  });
}

/**
 * Changes an entity in a YAML file to `updated`, which is the whole entity.
 * Comments, key order and quotes stay as they are, except on what is removed,
 * and so do other entities. Spacing may change. If nothing is different, it
 * gives back the same text. If `entity` is undefined, it is the only one in the file.
 *
 * To change annotations only, `setEntityAnnotations` leaves the spacing too.
 *
 * Throws a `NotFoundError` if the entity isn't in the file, and an `InputError`
 * if the file isn't valid YAML, or can't be changed.
 *
 * @public
 */
export function updateEntityInYaml(
  content: string,
  entity: CompoundEntityRef | undefined,
  updated: object,
): string {
  const docs = parse(content);
  const index = indexOf(docs, entity);
  const doc = docs[index];
  // Without what JSON leaves out, such as undefined.
  const value = JSON.parse(JSON.stringify(updated));
  if (isDeepStrictEqual(doc.toJS(), value)) {
    return content;
  }
  const expected = docs.map(d => d.toJS());
  expected[index] = value;
  return writeChecked(docs, content, expected, () => {
    doc.contents = change(doc, doc.contents, value) as any;
  });
}

/**
 * Removes an entity from a YAML file. Gives `null` if that leaves nothing, so
 * the file can be deleted. Throws as `updateEntityInYaml` does.
 *
 * @public
 */
export function removeEntityFromYaml(
  content: string,
  entity: CompoundEntityRef,
): string | null {
  const docs = parse(content);
  docs.splice(indexOf(docs, entity), 1);
  const expected = docs.map(doc => doc.toJS());
  return expected.every(value => value === null)
    ? null
    : writeChecked(docs, content, expected);
}

/**
 * The YAML of a new entity.
 *
 * @public
 */
export function entityToYaml(entity: object): string {
  return new Document(JSON.parse(JSON.stringify(entity)), NEW_OPTIONS).toString(
    { lineWidth: 0 },
  );
}
