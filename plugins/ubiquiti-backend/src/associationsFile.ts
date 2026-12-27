import { InputError } from '@backstage/errors';
import {
  getUbiquitiSiteEntityRef,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import {
  parseUbiquitiAssociations,
  UbiquitiAssociation,
} from '@beverts312/backstage-plugin-ubiquiti-node';
import { isDeepStrictEqual } from 'util';
import {
  isMap,
  isScalar,
  isSeq,
  Pair,
  parse,
  parseDocument,
  stringify,
  YAMLMap,
} from 'yaml';

/** Some YAML parsers read a MAC address with only digits as a number. */
const quote = (macAddress: string) => `'${macAddress}'`;

const entryLines = (
  { ref, clientMac }: UbiquitiAssociation,
  indent: string,
  eol: string,
) =>
  [
    `${indent}- ref: ${stringify(ref, { lineWidth: 0 }).trimEnd()}`,
    ...(clientMac ? [`${indent}  clientMac: ${quote(clientMac)}`] : []),
  ]
    .map(line => `${line}${eol}`)
    .join('');

const lineStart = (text: string, at: number) =>
  text.lastIndexOf('\n', at - 1) + 1;
const nextLine = (text: string, at: number) => {
  const end = text.indexOf('\n', at);
  return end < 0 ? text.length : end + 1;
};
const splice = (text: string, from: number, to: number, insert: string) =>
  text.slice(0, from) + insert + text.slice(to);

const pairOf = (map: YAMLMap, key: string) =>
  map.items.find(item => isScalar(item.key) && item.key.value === key) as
    | Pair<any, any>
    | undefined;

/**
 * Changes only the lines of one entry. Undefined, or something wrong, if the
 * file is written in a way that this doesn't handle, such as `[{ ref: x }]`.
 */
function editText(
  content: string,
  index: number,
  entry: UbiquitiAssociation | undefined,
): string | undefined {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const text = /\n$/.test(content) ? content : `${content}${eol}`;
  const root = parseDocument(text).contents;
  const list = isMap(root) ? pairOf(root, 'entities') : undefined;
  const items = list?.value;
  if (!list || !isSeq(items)) {
    return undefined;
  }
  const keyEnd = list.key.range[1] + 1; // after the colon

  if (!items.items.length) {
    // `entities: []`
    const withoutList = splice(text, keyEnd, items.range![1], '');
    const at = nextLine(withoutList, keyEnd);
    return entry && splice(withoutList, at, at, entryLines(entry, '  ', eol));
  }
  if (items.flow) {
    return undefined;
  }

  /** Where an entry's lines start and end, without comments around them. */
  const linesOf = (item: any): [number, number] | undefined =>
    isMap(item) && !item.flow
      ? [
          lineStart(text, item.range![0]),
          Math.max(
            ...item.items.map((pair: any) =>
              nextLine(text, (pair.value ?? pair.key).range[1] - 1),
            ),
          ),
        ]
      : undefined;

  const target = items.items[index] as any;
  if (!target) {
    const last = linesOf(items.items[items.items.length - 1]);
    const indent = last && /^\s*/.exec(text.slice(last[0]))![0];
    return entry && last
      ? splice(text, last[1], last[1], entryLines(entry, indent!, eol))
      : undefined;
  }
  const lines = linesOf(target);
  if (!lines) {
    return undefined;
  }
  if (!entry) {
    const without = splice(text, ...lines, '');
    return items.items.length > 1
      ? without
      : splice(without, keyEnd, keyEnd, ' []');
  }
  const clientMac = quote(entry.clientMac!);
  const old = pairOf(target, 'clientMac');
  if (old) {
    const [from, to] = old.value.range;
    return splice(text, from, to, clientMac);
  }
  const refPair = pairOf(target, 'ref')!;
  const from = refPair.key.range[0];
  const at = nextLine(text, refPair.value.range[1] - 1);
  const indent = ' '.repeat(from - lineStart(text, from));
  return splice(text, at, at, `${indent}clientMac: ${clientMac}${eol}`);
}

/**
 * Adds an entity to a site's associations file, links one that is there to a
 * client, or takes one out if there is no `entry`. The rest of the file stays
 * as it is. Throws an `InputError` if the file is not valid.
 */
export function editAssociationsFile(
  content: string | undefined,
  site: UbiquitiSiteRef,
  ref: string,
  entry: { clientMac?: string } | undefined,
): string {
  if (content === undefined) {
    if (!entry) {
      throw new InputError('There is no associations file');
    }
    const head = `site: ${getUbiquitiSiteEntityRef(site)}\nentities:\n`;
    return head + entryLines({ ref, ...entry }, '  ', '\n');
  }
  const associations = parseUbiquitiAssociations(content, site);
  const found = associations.findIndex(other => other.ref === ref);
  const index = found < 0 ? associations.length : found;
  if (entry ? found >= 0 && !entry.clientMac : found < 0) {
    return content; // nothing to change
  }

  const expected = parse(content);
  if (!entry) {
    expected.entities.splice(index, 1);
  } else if (found < 0) {
    expected.entities.push({
      ref,
      ...(entry.clientMac && { clientMac: entry.clientMac }),
    });
  } else {
    expected.entities[index].clientMac = entry.clientMac;
  }
  const holds = (text: string) => {
    try {
      return isDeepStrictEqual(parse(text), expected);
    } catch {
      return false;
    }
  };
  const edited = editText(content, index, entry && { ref, ...entry });
  if (edited !== undefined && holds(edited)) {
    return edited;
  }

  // An unusual layout. This keeps comments and order, but may change spacing.
  const document = parseDocument(content);
  if (!entry) {
    document.deleteIn(['entities', index]);
  } else if (found < 0) {
    document.addIn(['entities'], expected.entities[index]);
  } else {
    document.setIn(['entities', index, 'clientMac'], entry.clientMac);
  }
  const rewritten = document.toString({ lineWidth: 0 });
  if (!holds(rewritten)) {
    throw new InputError(`Could not change ${ref} in the file`);
  }
  return rewritten;
}
