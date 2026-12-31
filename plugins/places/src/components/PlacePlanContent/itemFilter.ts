import { parseEntityRef } from '@backstage/catalog-model';
import { VENDOR_ANNOTATION } from '@beverts312/backstage-plugin-places-common';
import { FloorPlanItem } from '../FloorPlan';

/** For a type or vendor that isn't known. */
export const UNKNOWN = 'Unknown';

/**
 * The vendors that this repo has plugins for, by what their types start with, and
 * the annotations that only their own devices have. Those of UniFi clients aren't
 * here, as they can be of any vendor.
 */
const VENDORS: { prefix: string; name: string; annotations: string[] }[] = [
  {
    prefix: 'hue-',
    name: 'Philips Hue',
    annotations: ['hue.beverts312.io/resource-id'],
  },
  {
    prefix: 'govee-',
    name: 'Govee',
    annotations: ['govee.beverts312.io/device-id'],
  },
  {
    prefix: 'nest-',
    name: 'Nest',
    annotations: ['nest.beverts312.io/device-id'],
  },
  {
    prefix: 'kasa-',
    name: 'Kasa',
    annotations: ['kasa.beverts312.io/device'],
  },
  {
    prefix: 'ring-',
    name: 'Ring',
    annotations: ['ring.beverts312.io/device-id'],
  },
  {
    prefix: 'ubiquiti-',
    name: 'Ubiquiti',
    annotations: ['ubiquiti.beverts312.io/device-mac'],
  },
];

/** `hue-light` as `Hue light`. */
export function toTitle(type: string): string {
  const words = type.replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toLocaleUpperCase() + words.slice(1);
}

/** Its type without the vendor, so that lights of all vendors have the same. */
export function getItemType({ ref, type, isMissing }: FloorPlanItem): string {
  if (isMissing) {
    return UNKNOWN;
  }
  const vendor = VENDORS.find(({ prefix }) => type?.startsWith(prefix));
  return toTitle(
    type?.slice(vendor?.prefix.length ?? 0) || type || parseEntityRef(ref).kind,
  );
}

/** Who makes it, by its annotations or `spec`, or else its type. */
export function getItemVendor(item: FloorPlanItem): string {
  const { type, vendor: ownVendor, annotations = {} } = item;
  return (
    annotations[VENDOR_ANNOTATION]?.trim() ||
    ownVendor?.trim() ||
    (
      VENDORS.find(vendor =>
        vendor.annotations.some(name => annotations[name] !== undefined),
      ) ?? VENDORS.find(({ prefix }) => type?.startsWith(prefix))
    )?.name ||
    UNKNOWN
  );
}

/** What to show. Of each, one has to match, or any if there are none. */
export interface ItemFilter {
  types: string[];
  vendors: string[];
  /** Whether to show nothing, whatever the others are. */
  isNone: boolean;
}

export const isShown = (item: FloorPlanItem, filter: ItemFilter): boolean =>
  !filter.isNone &&
  (!filter.types.length || filter.types.includes(getItemType(item))) &&
  (!filter.vendors.length || filter.vendors.includes(getItemVendor(item)));

/** What can be chosen: what there is, and what is chosen already. */
export function getOptions(values: string[], chosen: string[]): string[] {
  return [...new Set([...values, ...chosen])].sort(
    (a, b) =>
      Number(a === UNKNOWN) - Number(b === UNKNOWN) || a.localeCompare(b),
  );
}
