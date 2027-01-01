import { z } from 'zod';
import { MediaStoreSettings } from './types';

/** What `spec.media` of a bucket or file system can have. */
const KEYS = ['store', 'path', 'workflows'];

const workflowSchema = z.strictObject({ automatic: z.boolean().optional() });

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
    return {
      settings: off,
      problems: [
        `spec.media: ${problem}. None of it counts, and no workflow is automatic there`,
      ],
      isUnreadable: true,
    };
  }
  const { workflows = {} } = media;
  if (!isObject(workflows)) {
    return {
      settings: off,
      problems: [
        'spec.media.workflows: Must be an object. No workflow is automatic there',
      ],
    };
  }
  const problems: string[] = [];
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
  return { settings: { workflows: Object.fromEntries(automatic) }, problems };
}
