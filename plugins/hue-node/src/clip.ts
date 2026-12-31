import { HueGamut, HueXy } from './color';

/*
 * The parts of the Hue bridge's API (CLIP v2) that are used here. See
 * https://developers.meethue.com/develop/hue-api-v2/api-reference/
 */

export interface ClipRef {
  rid: string;
  rtype: string;
}

export interface ClipResource {
  id: string;
  type: string;
  owner?: ClipRef;
  [key: string]: unknown;
}

export interface ClipDevice extends ClipResource {
  product_data: {
    model_id: string;
    manufacturer_name: string;
    product_name: string;
    /** What it is, such as `plug` or `sultan_bulb`. */
    product_archetype?: string;
  };
  metadata: { name: string };
  services: ClipRef[];
}

export interface ClipGroup extends ClipResource {
  metadata: { name: string };
  children: ClipRef[];
  services: ClipRef[];
}

/** What can be sent to a light or a group of lights. */
export interface ClipLightUpdate {
  on?: { on: boolean };
  dimming?: { brightness: number };
  color?: { xy: HueXy };
  color_temperature?: { mirek: number };
}

/** A `light` or `grouped_light` service. */
export interface ClipLight extends ClipResource {
  owner: ClipRef;
  on?: { on: boolean };
  dimming?: { brightness: number };
  color?: { xy?: HueXy; gamut?: HueGamut };
  color_temperature?: {
    mirek?: number | null;
    mirek_valid?: boolean;
    mirek_schema?: { mirek_minimum: number; mirek_maximum: number };
  };
}

export interface ClipConnectivity extends ClipResource {
  status: string;
}

export interface ClipEvent {
  type: 'update' | 'add' | 'delete' | 'error';
  data: Array<Partial<ClipResource> & { id: string }>;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Events carry only what changed, at any depth, so merge them in. */
export function mergeClip<T>(base: T, patch: unknown): T {
  if (!isObject(base) || !isObject(patch)) {
    return patch as T;
  }
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    result[key] = mergeClip(result[key], value);
  }
  return result as T;
}
