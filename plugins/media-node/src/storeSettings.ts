import { isUsableKey } from '@beverts312/backstage-plugin-storage-common';
import { z } from 'zod';
import { parseBucketRef } from './defaults';
import { MediaOutputPlace, MediaStoreSettings } from './types';

/** What `spec.media` of a bucket or file system can have. */
const KEYS = ['store', 'path', 'workflows', 'thumbnails', 'proxies'];
/** Those that say where files go. */
export const OUTPUTS = ['thumbnails', 'proxies'] as const;

const workflowSchema = z.strictObject({ automatic: z.boolean().optional() });

/** A folder in a bucket, without a slash at either end. */
export const folderSchema = z
  .string()
  .transform(path => path.replace(/^\/|\/$/g, ''))
  .refine(
    path => !path || isUsableKey(path),
    "Must be a folder, with no empty, '.' or '..' part",
  );

const placeSchema = z.strictObject({
  bucket: z.string().transform((value, context) => {
    try {
      return parseBucketRef(value);
    } catch (error) {
      context.addIssue({ code: 'custom', message: (error as Error).message });
      return z.NEVER;
    }
  }),
  path: folderSchema.default(''),
});

/** Reads where files go, or what is wrong with it. */
export function readOutputPlace(
  value: unknown,
  name: string,
): MediaOutputPlace {
  const parsed = placeSchema.safeParse(value);
  if (parsed.success) {
    return parsed.data;
  }
  const [{ path, message }] = parsed.error.issues;
  return { problem: `${[name, ...path].join('.')}: ${message}` };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const NO_SETTINGS: MediaStoreSettings = { workflows: {} };

/**
 * Reads the settings in `spec.media`. A mistake never turns something on: a workflow with one
 * isn't automatic, and if it isn't clear which one it is about, none is.
 */
export function readStoreSettings(media: unknown): {
  settings: MediaStoreSettings;
  /** For the log. */
  problems: string[];
  /** Whether nothing in it counts. */
  isUnreadable?: boolean;
} {
  if (media === undefined) {
    return { settings: NO_SETTINGS, problems: [] };
  }
  const off = { workflows: {}, hasNoAutomatic: true };
  const unknown = isObject(media)
    ? Object.keys(media).find(key => !KEYS.includes(key))
    : undefined;
  if (!isObject(media) || unknown !== undefined) {
    const problem =
      unknown === undefined
        ? 'Must be an object'
        : `'${unknown}' is not one of ${KEYS.join(', ')}`;
    const place = { problem: `spec.media: ${problem}` };
    return {
      // It could be a typo in the name of one of them.
      settings: { ...off, thumbnails: place, proxies: place },
      problems: [
        `spec.media: ${problem}. None of it counts, and no workflow is automatic there`,
      ],
      isUnreadable: true,
    };
  }
  const problems: string[] = [];
  const places: Pick<MediaStoreSettings, (typeof OUTPUTS)[number]> = {};
  for (const key of OUTPUTS.filter(name => media[name] !== undefined)) {
    const place = readOutputPlace(media[key], `spec.media.${key}`);
    places[key] = place;
    if ('problem' in place) {
      problems.push(`${place.problem}. Workflows that make these will fail`);
    }
  }
  const { workflows = {} } = media;
  if (!isObject(workflows)) {
    return {
      settings: { ...off, ...places },
      problems: [
        ...problems,
        'spec.media.workflows: Must be an object. No workflow is automatic there',
      ],
    };
  }
  const automatic = Object.entries(workflows).flatMap(
    ([id, value]): Array<[string, boolean]> => {
      const parsed = workflowSchema.safeParse(value);
      if (!parsed.success) {
        const [{ path, message }] = parsed.error.issues;
        problems.push(
          `${['spec.media.workflows', id, ...path].join(
            '.',
          )}: ${message}. It isn't automatic there`,
        );
        return [[id, false]];
      }
      const { automatic: isAutomatic } = parsed.data;
      return isAutomatic === undefined ? [] : [[id, isAutomatic]];
    },
  );
  return {
    settings: { workflows: Object.fromEntries(automatic), ...places },
    problems,
  };
}
