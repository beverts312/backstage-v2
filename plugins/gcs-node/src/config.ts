import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

/** Who may read a bucket over HTTP. @public */
export type GcsHttpAccess = 'none' | 'authenticated' | 'public';

/** One entry of `gcs.buckets`. @public */
export interface GcsBucketConfig {
  name: string;
  /** Empty, or ending in `/`. */
  prefix: string;
  http: GcsHttpAccess;
  maxBytes?: number;
  allowedContentTypes?: string[];
  cacheControl?: string;
  indexDocument?: string;
}

/** The `gcs` config. @public */
export interface GcsConfig {
  projectId?: string;
  /** CSP `frame-ancestors` sources. */
  frameAncestors: string[];
  sandboxActiveContent: boolean;
  buckets: GcsBucketConfig[];
}

const BUCKET_NAME = /^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/;
const MIME_TYPE =
  /^[a-z0-9][a-z0-9!#$&^_.+-]*\/(?:\*|[a-z0-9][a-z0-9!#$&^_.+-]*)$/;
const HTTP_ACCESS: GcsHttpAccess[] = ['none', 'authenticated', 'public'];
const CSP_KEYWORDS = ['self', 'none'];

/** Lower-case MIME type without parameters. */
export function normalizeContentType(value: string): string {
  return value.split(';')[0].trim().toLowerCase();
}

/** Whether a content type matches an allow list such as `['image/*']`. */
export function isAllowedContentType(
  allowed: string[] | undefined,
  contentType: string,
): boolean {
  if (!allowed) {
    return true;
  }
  const type = normalizeContentType(contentType);
  return allowed.some(
    entry =>
      entry === type ||
      (entry.endsWith('/*') && type.startsWith(entry.slice(0, -1))),
  );
}

function normalizePrefix(prefix: string, path: string): string {
  const trimmed = prefix.trim().replace(/^\/+/, '').replace(/\/+$/, '');
  if (trimmed === '') {
    return '';
  }
  if (trimmed.split('/').some(s => s === '' || s === '.' || s === '..')) {
    throw new InputError(
      `Invalid config at ${path}: '${prefix}' has an empty, '.' or '..' segment`,
    );
  }
  return `${trimmed}/`;
}

function readBucket(config: Config, index: number): GcsBucketConfig {
  const path = `gcs.buckets[${index}]`;
  const name = config.getString('name').trim();
  if (!BUCKET_NAME.test(name)) {
    throw new InputError(
      `Invalid config at ${path}.name: '${name}' is not a bucket name`,
    );
  }
  const http = (config.getOptionalString('http') ?? 'none') as GcsHttpAccess;
  if (!HTTP_ACCESS.includes(http)) {
    throw new InputError(
      `Invalid config at ${path}.http: '${http}' is not one of ${HTTP_ACCESS.join(
        ', ',
      )}`,
    );
  }
  const maxBytes = config.getOptionalNumber('maxBytes');
  if (
    maxBytes !== undefined &&
    (!Number.isSafeInteger(maxBytes) || maxBytes <= 0)
  ) {
    throw new InputError(
      `Invalid config at ${path}.maxBytes: must be a positive whole number of bytes, got ${maxBytes}`,
    );
  }
  const allowedContentTypes = config
    .getOptionalStringArray('allowedContentTypes')
    ?.map(type => type.trim().toLowerCase());
  for (const type of allowedContentTypes ?? []) {
    if (!MIME_TYPE.test(type)) {
      throw new InputError(
        `Invalid config at ${path}.allowedContentTypes: '${type}' is not a MIME type`,
      );
    }
  }
  const indexDocument = config.getOptionalString('indexDocument')?.trim();
  if (indexDocument && /[/\\]/.test(indexDocument)) {
    throw new InputError(
      `Invalid config at ${path}.indexDocument: '${indexDocument}' must be a file name without slashes`,
    );
  }
  return {
    name,
    prefix: normalizePrefix(
      config.getOptionalString('prefix') ?? '',
      `${path}.prefix`,
    ),
    http,
    ...(maxBytes !== undefined ? { maxBytes } : {}),
    ...(allowedContentTypes ? { allowedContentTypes } : {}),
    ...(config.getOptionalString('cacheControl')
      ? { cacheControl: config.getString('cacheControl') }
      : {}),
    ...(indexDocument ? { indexDocument } : {}),
  };
}

/** Reads and checks `gcs`; a bad config stops the backend from starting. @public */
export function readGcsConfig(config: Config): GcsConfig {
  const gcs = config.getOptionalConfig('gcs');
  const buckets = (gcs?.getOptionalConfigArray('buckets') ?? []).map(
    (bucket, index) => readBucket(bucket, index),
  );
  const seen = new Set<string>();
  for (const { name } of buckets) {
    if (seen.has(name)) {
      throw new InputError(
        `Invalid config at gcs.buckets: bucket '${name}' is listed twice`,
      );
    }
    seen.add(name);
  }
  // `self` and `none` are only keywords inside quotes, so add them.
  const frameAncestors = (
    gcs?.getOptionalStringArray('frameAncestors') ?? ["'self'"]
  ).map(source =>
    CSP_KEYWORDS.includes(source.trim()) ? `'${source.trim()}'` : source.trim(),
  );
  const projectId = gcs?.getOptionalString('projectId')?.trim();
  return {
    ...(projectId ? { projectId } : {}),
    frameAncestors,
    sandboxActiveContent:
      gcs?.getOptionalBoolean('sandboxActiveContent') ?? true,
    buckets,
  };
}
