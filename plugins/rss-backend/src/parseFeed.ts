import { XMLParser } from 'fast-xml-parser';
import { MAX_ITEMS } from '@beverts312/backstage-plugin-rss-common';
import { sanitizeSummary, toPlainText } from './sanitize';

/** A feed item, in the shape the API returns and the cache stores. */
export type ParsedItem = {
  title: string;
  link: string;
  publishedAt: string | null;
  author: string | null;
  summary: string | null;
};

const ARRAY_TAGS = new Set(['item', 'entry', 'link']);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  isArray: name => ARRAY_TAGS.has(name),
});

/** The text of a parsed node, which is a string, number or `{ '#text' }`. */
function text(node: unknown): string | undefined {
  if (typeof node === 'string') {
    return node;
  }
  if (typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return text(node[0]);
  }
  if (node && typeof node === 'object') {
    return text((node as Record<string, unknown>)['#text']);
  }
  return undefined;
}

function httpUrl(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function isoDate(value: string | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = new Date(value.trim());
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function item(fields: {
  title?: string;
  link?: string;
  date?: string;
  author?: string;
  summary?: string;
}): ParsedItem | undefined {
  const link = httpUrl(fields.link);
  if (!link) {
    return undefined;
  }
  return {
    title: (fields.title && toPlainText(fields.title)) || link,
    link,
    publishedAt: isoDate(fields.date),
    author: (fields.author && toPlainText(fields.author)) || null,
    summary: fields.summary ? sanitizeSummary(fields.summary) : null,
  };
}

type Node = Record<string, unknown>;

function rssItem(node: Node): ParsedItem | undefined {
  return item({
    title: text(node.title),
    link: text(node.link) ?? text(node.guid),
    date: text(node.pubDate) ?? text(node['dc:date']),
    author: text(node['dc:creator']) ?? text(node.author),
    summary: text(node['content:encoded']) ?? text(node.description),
  });
}

function atomLink(links: unknown): string | undefined {
  const all = (Array.isArray(links) ? links : []) as Node[];
  const alternate = all.find(
    link => !link['@_rel'] || link['@_rel'] === 'alternate',
  );
  return text((alternate ?? all[0])?.['@_href']);
}

function atomEntry(node: Node): ParsedItem | undefined {
  const author = node.author as Node | undefined;
  return item({
    title: text(node.title),
    link: atomLink(node.link),
    date: text(node.published) ?? text(node.updated),
    author: text(author?.name),
    summary: text(node.summary) ?? text(node.content),
  });
}

/** Newest first. Items without a date keep their place after dated ones. */
function byNewest(a: ParsedItem, b: ParsedItem): number {
  if (a.publishedAt && b.publishedAt) {
    return a.publishedAt < b.publishedAt ? 1 : -1;
  }
  if (a.publishedAt) {
    return -1;
  }
  return b.publishedAt ? 1 : 0;
}

/**
 * Parses an RSS 2.0 or Atom document into items, newest first, at most
 * MAX_ITEMS. Items without a valid http(s) link are dropped.
 *
 * @throws if the document is not an RSS or Atom feed.
 */
export function parseFeed(xml: string): ParsedItem[] {
  let doc: Record<string, unknown>;
  try {
    doc = parser.parse(xml);
  } catch (error) {
    throw new Error(`Feed is not valid XML: ${(error as Error).message}`);
  }

  const channel = (doc.rss as Node | undefined)?.channel as Node | undefined;
  const atom = doc.feed as Node | undefined;

  let items: Array<ParsedItem | undefined>;
  if (channel) {
    items = ((channel.item as Node[] | undefined) ?? []).map(rssItem);
  } else if (atom) {
    items = ((atom.entry as Node[] | undefined) ?? []).map(atomEntry);
  } else {
    throw new Error('Document is not an RSS 2.0 or Atom feed');
  }

  return items
    .filter((entry): entry is ParsedItem => entry !== undefined)
    .sort(byNewest)
    .slice(0, MAX_ITEMS);
}
