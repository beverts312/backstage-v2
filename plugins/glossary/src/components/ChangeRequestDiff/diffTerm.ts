import {
  TermAlias,
  TermInput,
} from '@beverts312/backstage-plugin-glossary-common';
import { diffWords } from 'diff';

/** A single value before and after a change; either side may be missing. */
export interface ValueChange<T> {
  before?: T;
  after?: T;
  changed: boolean;
}

/** A list compared as a set: what was added, removed and kept. */
export interface SetChange<T> {
  added: T[];
  removed: T[];
  kept: T[];
  changed: boolean;
}

/** A run of text that was added, removed or kept. */
export interface TextPart {
  value: string;
  added: boolean;
  removed: boolean;
}

/** The field-level difference between two versions of a term. */
export interface TermDiff {
  name: ValueChange<string>;
  definition: { parts: TextPart[]; changed: boolean };
  aliases: SetChange<TermAlias>;
  relatedTermIds: SetChange<string>;
  ownerRef: ValueChange<string>;
}

function valueChange<T>(before: T | undefined, after: T | undefined) {
  return { before, after, changed: before !== after };
}

function setChange<T>(
  before: T[],
  after: T[],
  key: (value: T) => string,
): SetChange<T> {
  const beforeKeys = new Set(before.map(key));
  const afterKeys = new Set(after.map(key));
  const added = after.filter(v => !beforeKeys.has(key(v)));
  const removed = before.filter(v => !afterKeys.has(key(v)));
  const kept = after.filter(v => beforeKeys.has(key(v)));
  return {
    added,
    removed,
    kept,
    changed: added.length > 0 || removed.length > 0,
  };
}

/**
 * Compares two versions of a term field by field. A missing `base` is a new
 * term, so everything is added; a missing `proposed` is a deletion, so
 * everything is removed. An alias whose kind changed counts as removed and
 * added again.
 */
export function diffTerm(
  base: TermInput | undefined,
  proposed: TermInput | undefined,
): TermDiff {
  const parts = diffWords(
    base?.definition ?? '',
    proposed?.definition ?? '',
  ).map(part => ({
    value: part.value,
    added: !!part.added,
    removed: !!part.removed,
  }));
  return {
    name: valueChange(base?.name, proposed?.name),
    definition: {
      parts,
      changed: parts.some(part => part.added || part.removed),
    },
    aliases: setChange(
      base?.aliases ?? [],
      proposed?.aliases ?? [],
      alias => `${alias.kind}:${alias.alias}`,
    ),
    relatedTermIds: setChange(
      base?.relatedTermIds ?? [],
      proposed?.relatedTermIds ?? [],
      id => id.toLocaleLowerCase('en-US'),
    ),
    ownerRef: {
      before: base?.ownerRef,
      after: proposed?.ownerRef,
      changed:
        (base?.ownerRef ?? '').toLocaleLowerCase('en-US') !==
        (proposed?.ownerRef ?? '').toLocaleLowerCase('en-US'),
    },
  };
}
