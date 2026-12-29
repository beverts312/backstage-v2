import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

/** Who may read a bucket over HTTP. @public */
export type S3HttpAccess = 'none' | 'authenticated' | 'public';

/** One entry of `s3.buckets`. @public */
export interface S3BucketConfig {
  name: string;
  /** The bucket's region, if it differs from `s3.region`. */
  region?: string;
  /** The bucket's endpoint, if it differs from `s3.endpoint`. */
  endpoint?: string;
  /** If it differs from `s3.forcePathStyle`. */
  forcePathStyle?: boolean;
  /** Empty, or ending in `/`. */
  prefix: string;
  http: S3HttpAccess;
  maxBytes?: number;
  allowedContentTypes?: string[];
  cacheControl?: string;
  indexDocument?: string;
}

/** The `s3` config. @public */
export interface S3Config {
  region?: string;
  /** A custom endpoint, for S3-compatible stores such as MinIO or R2. */
  endpoint?: string;
  forcePathStyle: boolean;
  /** CSP `frame-ancestors` sources. */
  frameAncestors: string[];
  sandboxActiveContent: boolean;
  buckets: S3BucketConfig[];
}

const BUCKET_NAME = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const REGION = /^[a-z0-9-]+$/;
const MIME_TYPE =
  /^[a-z0-9][a-z0-9!#$&^_.+-]*\/(?:\*|[a-z0-9][a-z0-9!#$&^_.+-]*)$/;
const HTTP_ACCESS: S3HttpAccess[] = ['none', 'authenticated', 'public'];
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

function readRegion(config: Config | undefined, path: string) {
  const region = config?.getOptionalString('region')?.trim();
  if (region && !REGION.test(region)) {
    throw new InputError(
      `Invalid config at ${path}.region: '${region}' is not a region`,
    );
  }
  return region || undefined;
}

function readEndpoint(config: Config | undefined, path: string) {
  const endpoint = config?.getOptionalString('endpoint')?.trim();
  if (!endpoint) {
    return undefined;
  }
  const url = URL.canParse(endpoint) ? new URL(endpoint) : undefined;
  if (!url || !['http:', 'https:'].includes(url.protocol)) {
    throw new InputError(
      `Invalid config at ${path}.endpoint: '${endpoint}' is not an http or https URL`,
    );
  }
  return endpoint;
}

function readBucket(config: Config, index: number): S3BucketConfig {
  const path = `s3.buckets[${index}]`;
  const name = config.getString('name').trim();
  if (!BUCKET_NAME.test(name) || name.includes('..')) {
    throw new InputError(
      `Invalid config at ${path}.name: '${name}' is not a bucket name`,
    );
  }
  const region = readRegion(config, path);
  const endpoint = readEndpoint(config, path);
  const forcePathStyle = config.getOptionalBoolean('forcePathStyle');
  const http = (config.getOptionalString('http') ?? 'none') as S3HttpAccess;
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
    ...(region ? { region } : {}),
    ...(endpoint ? { endpoint } : {}),
    ...(forcePathStyle !== undefined ? { forcePathStyle } : {}),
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

/** Reads and checks `s3`; a bad config stops the backend from starting. @public */
export function readS3Config(config: Config): S3Config {
  const s3 = config.getOptionalConfig('s3');
  const buckets = (s3?.getOptionalConfigArray('buckets') ?? []).map(
    (bucket, index) => readBucket(bucket, index),
  );
  const seen = new Set<string>();
  for (const { name } of buckets) {
    if (seen.has(name)) {
      throw new InputError(
        `Invalid config at s3.buckets: bucket '${name}' is listed twice`,
      );
    }
    seen.add(name);
  }
  const endpoint = readEndpoint(s3, 's3');
  // `self` and `none` are only keywords inside quotes, so add them.
  const frameAncestors = (
    s3?.getOptionalStringArray('frameAncestors') ?? ["'self'"]
  ).map(source =>
    CSP_KEYWORDS.includes(source.trim()) ? `'${source.trim()}'` : source.trim(),
  );
  const region = readRegion(s3, 's3');
  return {
    ...(region ? { region } : {}),
    ...(endpoint ? { endpoint } : {}),
    forcePathStyle: s3?.getOptionalBoolean('forcePathStyle') ?? false,
    frameAncestors,
    sandboxActiveContent:
      s3?.getOptionalBoolean('sandboxActiveContent') ?? true,
    buckets,
  };
}
