import { InputError } from '@backstage/errors';
import {
  MediaAccess,
  MediaAssetChange,
  MediaAssetDetails,
  MediaAssetSharing,
  MediaAssetSpec,
  parseMediaAssetChange,
} from '@beverts312/backstage-plugin-media-common';
import { isDeepStrictEqual } from 'util';

export type Fields = Record<string, any>;

export interface EditableFields {
  details: MediaAssetDetails;
  relatedTo: string[];
  /** Only if it was set by hand. */
  location?: MediaAssetSpec['location'];
  sharing: MediaAssetSharing;
}

const LISTS = ['readers', 'editors', 'admins'] as const;

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const textOf = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

function check(input: unknown, namespace: string): MediaAssetChange {
  const result = parseMediaAssetChange(input, namespace);
  if (!result.success) {
    throw new InputError(
      result.problems
        .map(({ path, message }) => `${path}: ${message}`)
        .join('; '),
    );
  }
  return result.data;
}

/** What an asset's YAML says, with refs in full. Throws if that has a mistake. */
export function readFields(content: Fields, namespace: string): EditableFields {
  const { metadata = {}, spec = {} } = content;
  if (!isFields(metadata) || !isFields(spec)) {
    throw new InputError('Its metadata and spec must have fields');
  }
  const { owner, system, relatedTo: related, location: place, access } = spec;
  // Texts and tags are as they are, as the catalog allows more than the form does.
  const {
    details,
    relatedTo = [],
    location,
    sharing,
  } = check(
    {
      details: { tags: [], system },
      relatedTo: related,
      location: place,
      sharing: { owner, access },
    },
    namespace,
  );
  const title = textOf(metadata.title);
  const description = textOf(metadata.description);
  return {
    details: {
      ...(title && { title }),
      ...(description && { description }),
      tags: Array.isArray(metadata.tags) ? metadata.tags.map(String) : [],
      ...(details!.system && { system: details!.system }),
    },
    relatedTo,
    ...(location && { location }),
    sharing: {
      owner: sharing!.owner,
      ...(sharing!.access && { access: sharing!.access }),
    },
  };
}

/** Sets a field, or takes it out if there is no value. */
function withField(fields: Fields, key: string, value: unknown): Fields {
  const { [key]: _old, ...others } = fields;
  return value === undefined ? others : { ...fields, [key]: value };
}

/** The lists as they are written, except for those that change. */
function changeAccess(
  written: unknown,
  now: MediaAccess = {},
  next: MediaAccess | undefined,
): Fields | undefined {
  if (!next) {
    return undefined;
  }
  const raw: Fields = isFields(written) ? written : {};
  let access = raw;
  for (const list of LISTS) {
    const old = now[list];
    if (!isDeepStrictEqual(old, next[list])) {
      // Those that stay are written as they were, such as without a namespace.
      const asWritten = (ref: string) => raw[list]?.[old?.indexOf(ref) ?? -1];
      access = withField(
        access,
        list,
        next[list]?.map(ref => asWritten(ref) ?? ref),
      );
    }
  }
  return access;
}

/**
 * Puts a change in an asset's YAML, and says which fields are different. All others stay
 * as they are written.
 */
export function changeFields(
  content: Fields,
  namespace: string,
  input: MediaAssetChange,
): { content: Fields; changed: string[] } {
  const now = readFields(content, namespace);
  const { details, relatedTo, location, sharing } = check(input, namespace);
  const changed: string[] = [];
  let metadata: Fields = content.metadata ?? {};
  let spec: Fields = content.spec ?? {};
  const differs = (key: string, before: unknown, after: unknown) => {
    if (isDeepStrictEqual(before, after)) {
      return false;
    }
    changed.push(key);
    return true;
  };

  if (details) {
    for (const key of ['title', 'description'] as const) {
      if (differs(key, now.details[key], details[key])) {
        metadata = withField(metadata, key, details[key]);
      }
    }
    if (differs('tags', now.details.tags, details.tags)) {
      const { tags } = details;
      metadata = withField(metadata, 'tags', tags.length ? tags : undefined);
    }
    if (differs('system', now.details.system, details.system)) {
      spec = withField(spec, 'system', details.system);
    }
  }
  if (relatedTo) {
    const next = [...new Set(relatedTo)];
    if (differs('relatedTo', now.relatedTo, next)) {
      // Those that stay are written as they were.
      const asWritten = (ref: string) =>
        spec.relatedTo?.[now.relatedTo.indexOf(ref)] ?? ref;
      spec = withField(
        spec,
        'relatedTo',
        next.length ? next.map(asWritten) : undefined,
      );
    }
  }
  // Left out, it stays, so that clients that don't know it can't take it out.
  if (location !== undefined) {
    const next = location ?? undefined;
    if (differs('location', now.location, next)) {
      spec = withField(spec, 'location', next);
    }
  }
  if (sharing) {
    if (differs('owner', now.sharing.owner, sharing.owner)) {
      spec = withField(spec, 'owner', sharing.owner);
    }
    if (differs('access', now.sharing.access, sharing.access)) {
      spec = withField(
        spec,
        'access',
        changeAccess(spec.access, now.sharing.access, sharing.access),
      );
    }
  }
  return {
    content: changed.length ? { ...content, metadata, spec } : content,
    changed,
  };
}
