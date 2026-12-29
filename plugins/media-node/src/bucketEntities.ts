import {
  ANNOTATION_LOCATION,
  DEFAULT_NAMESPACE,
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { JsonObject } from '@backstage/types';
import { readGcsConfig } from '@beverts312/backstage-plugin-gcs-node';
import { readS3Config } from '@beverts312/backstage-plugin-s3-node';
import {
  BucketLocation,
  getBucketLocation,
  isUsableKey,
} from '@beverts312/backstage-plugin-storage-common';
import { resolve } from 'path';
import { z } from 'zod';
import { STORE_NAME } from './config';

const name = z
  .string()
  .regex(STORE_NAME, 'Must have only a-z, 0-9 and -, such as raw-footage');
const settings = z.record(z.string(), z.unknown());

/** `spec.media` of a bucket. What is in `scan` is checked by those who use it. */
const mediaSchema = z.strictObject({
  store: name,
  path: z
    .string()
    .transform(path => path.replace(/^\/|\/$/g, ''))
    .refine(
      path => !path || isUsableKey(path),
      "Must be a folder, with no empty, '.' or '..' part",
    )
    .optional(),
  scan: z
    .strictObject({
      id: name.optional(),
      path: z.string().optional(),
      layout: z.enum(['folder', 'flat']),
      defaults: settings.optional(),
      schedule: settings.optional(),
      writeTo: settings.optional(),
      derive: settings.optional(),
    })
    .optional(),
});

/** A media store that the entity of a bucket describes. */
export interface BucketStoreEntry {
  store: string;
  location: BucketLocation;
  /** The folder in the bucket. Empty for all of it. */
  path: string;
  /** Like an entry of `media.ingest`. */
  scan?: JsonObject & { id: string; store: string };
}

/** GitHub has the same file under both. */
const sameView = (url: string) => url.replace(/\/blob\//, '/tree/');

/** Where the entities of buckets have to be from, to be media stores. */
export function readBucketLocations(config: Config): string[] {
  return (config.getOptionalStringArray('media.buckets.locations') ?? []).map(
    (location, index) => {
      if (!/^https?:/i.test(location)) {
        return `file:${resolve(location)}${/[/\\]$/.test(location) ? '/' : ''}`;
      }
      const invalid = (problem: string) =>
        new InputError(
          `Invalid config at media.buckets.locations[${index}]: ${problem}`,
        );
      if (!URL.canParse(location)) {
        throw invalid(`'${location}' is not a URL`);
      }
      const { href, pathname, search, hash } = new URL(location);
      // Without a branch, anyone who can push one could make it say anything.
      if (!/\/(blob|tree)\/[^/]+\//.test(pathname) || search || hash) {
        throw invalid(
          `'${location}' has to name a branch, and a file or a folder that ends in a slash, such as https://github.com/acme/catalog/tree/main/buckets/`,
        );
      }
      return `url:${sameView(href)}`;
    },
  );
}

/** Whether the entity was read from one of the places. The catalog says from where. */
export function isFrom(locations: string[], entity: Entity): boolean {
  const from = entity.metadata.annotations?.[ANNOTATION_LOCATION] ?? '';
  let location = from;
  if (from.startsWith('url:')) {
    const target = from.slice('url:'.length);
    if (!URL.canParse(target)) {
      return false;
    }
    const url = new URL(target); // Without any `..`.
    if (url.search || url.hash) {
      return false;
    }
    location = `url:${sameView(url.href)}`;
  }
  return locations.some(allowed =>
    allowed.endsWith('/') ? location.startsWith(allowed) : location === allowed,
  );
}

/** Finds out which buckets people can read without access to an asset. */
export function createOpenBucketCheck(config: Config) {
  const s3 = readS3Config(config);
  const open = {
    aws: s3.buckets.filter(
      b => b.http !== 'none' && !(b.endpoint ?? s3.endpoint),
    ),
    google: readGcsConfig(config).buckets.filter(b => b.http !== 'none'),
  };
  return ({ vendor, bucket }: BucketLocation) =>
    open[vendor].some(b => b.name === bucket);
}

/** Reads the entity of a bucket with `spec.media`. Throws if something is wrong. */
export function readBucketEntity(
  entity: Entity,
  isOpen: (location: BucketLocation) => boolean,
): BucketStoreEntry {
  const parsed = mediaSchema.safeParse(entity.spec?.media);
  if (!parsed.success) {
    throw new InputError(
      parsed.error.issues
        .map(
          ({ path, message }) =>
            `${['spec.media', ...path].join('.')}: ${message}`,
        )
        .join('; '),
    );
  }
  const location = getBucketLocation(entity);
  if (!location) {
    throw new InputError(
      'spec: it needs the vendor aws or google, and the externalId of the bucket',
    );
  }
  if (entity.spec?.publicAccess === true) {
    throw new InputError(
      'spec.publicAccess: people can read the files of a public bucket without access to the asset',
    );
  }
  if (isOpen(location)) {
    throw new InputError(
      `${location.bucket} has http in the app config, which lets people read its files without access to the asset. Set it to none`,
    );
  }
  const { store, path = '', scan } = parsed.data;
  const { owner } = entity.spec ?? {};
  return {
    store,
    location,
    path,
    ...(scan && {
      scan: {
        ...(scan as JsonObject),
        id: scan.id ?? store,
        store,
        defaults: {
          ...(typeof owner === 'string' && {
            owner: stringifyEntityRef(
              parseEntityRef(owner, {
                defaultKind: 'group',
                defaultNamespace:
                  entity.metadata.namespace ?? DEFAULT_NAMESPACE,
              }),
            ),
          }),
          ...(scan.defaults as JsonObject | undefined),
        },
      },
    }),
  };
}
