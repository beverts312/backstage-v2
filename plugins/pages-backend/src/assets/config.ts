import { Config } from '@backstage/config';

/** Limits on uploaded assets. */
export interface AssetLimits {
  /** Largest upload, in bytes. */
  maxSize: number;
  /** Allowed MIME types, in lower case; `type/*` allows a whole type. */
  allowedTypes: string[];
}

/** Uploads are limited to 10 MiB by default. */
export const DEFAULT_MAX_ASSET_SIZE = 10 * 1024 * 1024;

/** Common images, documents and archives. SVG is left out on purpose. */
export const DEFAULT_ALLOWED_ASSET_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
  'application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];

const MIME_TYPE =
  /^[a-z0-9][a-z0-9!#$&^_.+-]*\/(?:\*|[a-z0-9][a-z0-9!#$&^_.+-]*)$/;

/** Reads `pages.assets` from config. */
export function readAssetLimits(config: Config): AssetLimits {
  const maxSize =
    config.getOptionalNumber('pages.assets.maxSize') ?? DEFAULT_MAX_ASSET_SIZE;
  if (!Number.isSafeInteger(maxSize) || maxSize <= 0) {
    throw new Error(
      `Invalid config at pages.assets.maxSize: must be a positive whole number of bytes, got ${maxSize}`,
    );
  }
  const allowedTypes = (
    config.getOptionalStringArray('pages.assets.allowedTypes') ??
    DEFAULT_ALLOWED_ASSET_TYPES
  ).map(type => type.trim().toLowerCase());
  for (const type of allowedTypes) {
    if (!MIME_TYPE.test(type)) {
      throw new Error(
        `Invalid config at pages.assets.allowedTypes: '${type}' is not a MIME type`,
      );
    }
  }
  return { maxSize, allowedTypes };
}

/** The bare, lower-case MIME type, without parameters such as charset. */
export function normalizeMimeType(value: string): string {
  return value.split(';')[0].trim().toLowerCase();
}

/** Whether the limits allow a MIME type. */
export function isAllowedType(limits: AssetLimits, mimeType: string): boolean {
  const type = normalizeMimeType(mimeType);
  return limits.allowedTypes.some(
    allowed =>
      allowed === type ||
      (allowed.endsWith('/*') && type.startsWith(allowed.slice(0, -1))),
  );
}

/** Image types that browsers render without running scripts. */
const INLINE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
]);

/** Whether an asset is served for display rather than as a download. */
export function isInlineType(mimeType: string): boolean {
  return INLINE_TYPES.has(normalizeMimeType(mimeType));
}
