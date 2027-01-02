import { PlaceSpec } from './types';

const PER_ITEM = ['position', 'size', 'rotation'];

/**
 * Measurements that a `spec` could have before they were only in the places
 * backend, by the list they are in. Those of the place itself are under ''.
 */
const IGNORED: Record<PlaceSpec['type'], Record<string, string[]>> = {
  building: {
    '': ['units'],
    floors: ['height', 'elevation'],
    contents: [...PER_ITEM, 'floor'],
  },
  room: { '': ['outline', 'openings', 'height'], contents: PER_ITEM },
  outdoor: { '': ['outline'], contents: PER_ITEM },
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A `spec` without the fields that are ignored, and which those were. */
export function dropIgnored(type: PlaceSpec['type'], written: object) {
  const ignored = new Set<string>();
  const drop = (value: unknown, fields: string[], path: string) => {
    if (!isObject(value)) {
      return value; // A mistake, which the schema reports.
    }
    return Object.fromEntries(
      Object.entries(value).filter(([field]) => {
        const isIgnored = fields.includes(field);
        if (isIgnored) {
          ignored.add(`${path}.${field}`);
        }
        return !isIgnored;
      }),
    );
  };
  const { '': own, ...lists } = IGNORED[type];
  const spec = drop(written, own, 'spec') as Record<string, unknown>;
  for (const [list, fields] of Object.entries(lists)) {
    const items = spec[list];
    if (Array.isArray(items)) {
      spec[list] = items.map(item => drop(item, fields, `spec.${list}[]`));
    }
  }
  return { spec, ignored: [...ignored] };
}
