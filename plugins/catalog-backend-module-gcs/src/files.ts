import {
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
  Entity,
  entityEnvelopeSchemaValidator,
} from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import { parseEntityYaml } from '@backstage/plugin-catalog-node';
import {
  GcsBucket,
  GcsObjectInfo,
} from '@beverts312/backstage-plugin-gcs-node';
import { minimatch } from 'minimatch';
import { AllowedEntity } from './config';

const validateEnvelope = entityEnvelopeSchemaValidator<Entity>();

/** The folders that a glob starts with, before anything that varies. */
export function fixedFolder(pattern: string): string {
  const folders = pattern.split('/').slice(0, -1);
  const varies = folders.findIndex(folder => /[*?[\]{}()!+@]/.test(folder));
  return (varies < 0 ? folders : folders.slice(0, varies)).join('/');
}

/** Whether a key, relative to the bucket's prefix, matches the pattern. */
export function isMatch(key: string, pattern: string): boolean {
  return minimatch(key, pattern, { nocomment: true, nonegate: true });
}

/** All objects in the bucket that match the pattern, sorted by key. */
export async function listFiles(
  bucket: GcsBucket,
  pattern: string,
  signal?: AbortSignal,
): Promise<GcsObjectInfo[]> {
  const objects: GcsObjectInfo[] = [];
  let pageToken: string | undefined;
  do {
    signal?.throwIfAborted();
    const page = await bucket.list({
      prefix: fixedFolder(pattern),
      recursive: true,
      ...(pageToken ? { pageToken } : {}),
    });
    objects.push(...page.objects);
    pageToken = page.nextPageToken;
  } while (pageToken);
  return objects
    .filter(({ key }) => isMatch(key, pattern))
    .sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** The object's page in Google Cloud, which asks for a Google sign-in. */
export function fileUrl(bucket: GcsBucket, key: string): string {
  const path = `${bucket.prefix}${key}`
    .split('/')
    .map(encodeURIComponent)
    .join('/');
  return `https://storage.cloud.google.com/${bucket.name}/${path}`;
}

/**
 * The entities in a file, with annotations that say where they come from. If
 * any is invalid, it throws an error that names the file.
 */
export function parseFile(data: Buffer, url: string): Entity[] {
  const location = { type: 'url', target: url };
  const entities: Entity[] = [];
  for (const result of parseEntityYaml(data, location)) {
    if (result.type === 'error') {
      throw result.error;
    }
    if (result.type !== 'entity') {
      continue;
    }
    let entity: Entity;
    try {
      entity = validateEnvelope(result.entity);
    } catch (error) {
      throw new InputError(
        `Invalid entity at url:${url}, ${(error as Error).message}`,
      );
    }
    entities.push({
      ...entity,
      metadata: {
        ...entity.metadata,
        annotations: {
          ...entity.metadata.annotations,
          // Last, so that a file can't say that it is another one.
          [ANNOTATION_LOCATION]: `url:${url}`,
          [ANNOTATION_ORIGIN_LOCATION]: `url:${url}`,
        },
      },
    });
  }
  return entities;
}

/** Whether an entity may be supplied. Ignores case, as `catalog.rules` does. */
export function isAllowed(entity: Entity, allow: AllowedEntity[]): boolean {
  const type = entity.spec?.type;
  return allow.some(
    allowed =>
      allowed.kind.toLowerCase() === entity.kind.toLowerCase() &&
      (allowed.type === undefined ||
        (typeof type === 'string' &&
          allowed.type.toLowerCase() === type.toLowerCase())),
  );
}
