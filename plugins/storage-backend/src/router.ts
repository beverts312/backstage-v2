import {
  AuditorService,
  AuditorServiceEvent,
  BackstageCredentials,
  BackstageUserPrincipal,
  CacheService,
  HttpAuthService,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import {
  KubernetesValidatorFunctions,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  ConflictError,
  InputError,
  NotAllowedError,
  NotFoundError,
} from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import { getCloudResourceSpec } from '@beverts312/backstage-plugin-cloud-resources-common';
import {
  BucketLocation,
  BucketUsage,
  getBucketLocation,
  getFilesystemMounts,
  isUsableFolder,
  isUsableKey,
  storageObjectDeletePermission,
  StorageObjectList,
  storageObjectReadPermission,
  storageObjectWritePermission,
  storageUsageReadPermission,
} from '@beverts312/backstage-plugin-storage-common';
import {
  StorageBucket,
  StorageBucketTarget,
  StorageService,
} from '@beverts312/backstage-plugin-storage-node';
import express from 'express';
import Router from 'express-promise-router';
import { PassThrough } from 'stream';
import { pipeline } from 'stream/promises';
import { TooLargeError, toUserError } from './errors';
import { ObjectSource, toObjectSource } from './folderObjects';
import { spec as openApiSpec } from './openapi';

const PAGE_SIZE = 200;
/** Providers only update the sizes once a day. */
const USAGE_TTL = { hours: 1 };

export interface RouterOptions {
  auditor: AuditorService;
  cache: CacheService;
  catalog: CatalogService;
  httpAuth: HttpAuthService;
  logger: LoggerService;
  permissions: PermissionsService;
  storage: StorageService;
}

type UserCredentials = BackstageCredentials<BackstageUserPrincipal>;

/** A header that saves an object under its own name, without its folders. */
function attachment(key: string): string {
  const name = key.split('/').pop()!;
  const ascii = name.replace(/[^\x20-\x7e]|["\\%]/g, '_');
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

function optionalText(req: express.Request, name: string): string | undefined {
  const value = req.query[name];
  if (value !== undefined && typeof value !== 'string') {
    throw new InputError(`Invalid ${name}: it can only be there once`);
  }
  return value || undefined;
}

function readKey(req: express.Request): string {
  const key = optionalText(req, 'key');
  if (!key || !isUsableKey(key)) {
    throw new InputError(
      "Invalid key: it can't be empty or too long, or have empty, '.' or '..' parts, control characters or backslashes",
    );
  }
  return key;
}

/**
 * The API for the objects of a bucket. Requests name the bucket's entity and never the
 * bucket itself, so only those in the catalog can be used, and by those who see them.
 * The files of a mounted file system can be listed and downloaded in the same way, but
 * not changed.
 */
export function createRouter(options: RouterOptions): express.Router {
  const { auditor, cache, catalog, httpAuth, logger, permissions, storage } =
    options;
  const { maxUploadBytes } = storage;
  const router = Router();

  /** Checks this first, so others can't find out which buckets there are. */
  async function authorize(
    req: express.Request,
    permission: BasicPermission,
    allowLimitedAccess = false,
  ): Promise<UserCredentials> {
    const credentials = await httpAuth.credentials(req, {
      allow: ['user'],
      allowLimitedAccess,
    });
    const [{ result }] = await permissions.authorize([{ permission }], {
      credentials,
    });
    if (result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(`Needs the permission ${permission.name}`);
    }
    return credentials;
  }

  /** Finds a resource in the catalog, as the user who asks for it. */
  async function findResource(
    req: express.Request,
    credentials: UserCredentials,
  ) {
    const { namespace, name } = req.params;
    const isRef =
      KubernetesValidatorFunctions.isValidNamespace(namespace.toLowerCase()) &&
      KubernetesValidatorFunctions.isValidObjectName(name);
    const ref = stringifyEntityRef({ kind: 'Resource', namespace, name });
    const entity = isRef
      ? await catalog.getEntityByRef(ref, { credentials })
      : undefined;
    return { ref, entity };
  }

  async function findBucket(
    req: express.Request,
    credentials: UserCredentials,
  ): Promise<{ ref: string; location: BucketLocation }> {
    const { ref, entity } = await findResource(req, credentials);
    const location = entity && getBucketLocation(entity);
    if (!location) {
      throw new NotFoundError(
        'There is no S3 or Cloud Storage bucket with this name in the catalog',
      );
    }
    return { ref, location };
  }

  /** The bucket with the ID of its account, which is on the account's entity. */
  async function toTarget(
    { vendor, bucket, region, accountRef }: BucketLocation,
    credentials: UserCredentials,
  ): Promise<StorageBucketTarget> {
    const account =
      accountRef && (await catalog.getEntityByRef(accountRef, { credentials }));
    const spec = account ? getCloudResourceSpec(account) : undefined;
    const accountId =
      spec?.success && 'accountId' in spec.data
        ? spec.data.accountId
        : undefined;
    if (typeof accountId !== 'string') {
      throw new InputError(
        "The bucket's entity needs an account with an accountId",
      );
    }
    return { vendor, bucket, region, accountId };
  }

  async function connect(
    location: BucketLocation,
    credentials: UserCredentials,
  ): Promise<StorageBucket> {
    const { vendor, bucket } = location;
    return storage.connect(
      vendor === 'aws'
        ? await toTarget(location, credentials)
        : { vendor, bucket },
    );
  }

  /** Finds a bucket or file system, to read from. */
  async function findSource(
    req: express.Request,
    credentials: UserCredentials,
  ): Promise<{
    ref: string;
    isFilesystem: boolean;
    /** Whether the size of an object is that of what is sent. */
    hasExactSize: boolean;
    open: () => Promise<ObjectSource>;
  }> {
    const { ref, entity } = await findResource(req, credentials);
    if (entity?.spec?.type === 'filesystem') {
      const folder = storage.openFilesystem(getFilesystemMounts(entity));
      if (!folder) {
        throw new NotFoundError('Backstage does not mount this file system');
      }
      return {
        ref,
        isFilesystem: true,
        hasExactSize: true,
        open: async () => toObjectSource(folder),
      };
    }
    const { location } = await findBucket(req, credentials);
    return {
      ref,
      isFilesystem: false,
      // Cloud Storage's client unpacks objects that are stored with gzip.
      hasExactSize: location.vendor === 'aws',
      open: () => connect(location, credentials),
    };
  }

  /** Does something with a bucket, and turns its errors into ones for the user. */
  async function using<T>(
    what: string,
    work: () => Promise<T>,
    source?: { isFilesystem: boolean },
  ): Promise<T> {
    try {
      return await work();
    } catch (error) {
      const userError = toUserError(error, maxUploadBytes, source);
      if (userError !== error) {
        logger.warn(`Failed to ${what}: ${error}`);
      }
      throw userError;
    }
  }

  /** Audits what someone does with an object, also if they aren't allowed to. */
  async function audited(
    req: express.Request,
    eventId: string,
    work: () => Promise<void>,
  ) {
    const { namespace, name } = req.params;
    const event: AuditorServiceEvent = await auditor.createEvent({
      eventId,
      severityLevel: 'medium',
      request: req,
      meta: {
        entityRef: stringifyEntityRef({ kind: 'Resource', namespace, name }),
        key: String(req.query.key ?? ''),
      },
    });
    try {
      await work();
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
    await event.success();
  }

  router.get('/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });

  router.get('/buckets/:namespace/:name/objects', async (req, res) => {
    const credentials = await authorize(req, storageObjectReadPermission);
    const folder = optionalText(req, 'prefix') ?? '';
    const pageToken = optionalText(req, 'pageToken');
    if (!isUsableFolder(folder)) {
      throw new InputError('Invalid prefix: it must be a folder, and end in /');
    }
    const source = await findSource(req, credentials);
    const page = await using(
      `list ${source.ref}`,
      async () =>
        (
          await source.open()
        ).list({ prefix: folder, pageToken, maxResults: PAGE_SIZE }),
      source,
    );
    const body: StorageObjectList = {
      folders: page.prefixes,
      objects: page.objects.map(({ key, size, updated }) => ({
        key,
        size,
        updated: updated.toISOString(),
      })),
      ...(page.nextPageToken ? { nextPageToken: page.nextPageToken } : {}),
      maxUploadBytes,
    };
    res.set('Cache-Control', 'no-store').json(body);
  });

  router.get('/buckets/:namespace/:name/usage', async (req, res) => {
    const credentials = await authorize(req, storageUsageReadPermission);
    const { ref, location } = await findBucket(req, credentials);
    const usage = await using(`get the size of ${ref}`, async () => {
      const target = await toTarget(location, credentials);
      const { vendor, accountId, region = '', bucket } = target;
      const key = ['usage', vendor, accountId, region, bucket].join('/');
      const cached = await cache.get<string>(key);
      if (cached) {
        return JSON.parse(cached) as BucketUsage;
      }
      const latest = await storage.getUsage(target);
      await cache.set(key, JSON.stringify(latest), { ttl: USAGE_TTL });
      return latest;
    });
    res.set('Cache-Control', 'no-store').json(usage);
  });

  router.put('/buckets/:namespace/:name/objects', async (req, res) => {
    await audited(req, 'object-upload', async () => {
      const credentials = await authorize(req, storageObjectWritePermission);
      const key = readKey(req);
      const overwrite = optionalText(req, 'overwrite') === 'true';
      if (Number(req.get('content-length') ?? 0) > maxUploadBytes) {
        throw new TooLargeError(
          `The file is too large. The limit is ${maxUploadBytes} bytes`,
        );
      }
      const { ref, location } = await findBucket(req, credentials);
      await using(`write to ${ref}`, async () => {
        const bucket = await connect(location, credentials);
        // Before reading the file, and once more when it is stored.
        if (!overwrite && (await bucket.head(key))) {
          throw new ConflictError('There already is an object with this name');
        }
        // Not the request itself: a failed write ends its stream, and that would also
        // end the connection, before the answer.
        const body = new PassThrough();
        const onClose = () => {
          if (!req.complete) {
            body.destroy(new Error('The upload was cancelled'));
          }
        };
        req.on('close', onClose);
        req.pipe(body);
        try {
          await bucket.put(key, body, {
            contentType: req.get('content-type') || 'application/octet-stream',
            ...(overwrite ? {} : { ifMatch: null }),
          });
        } finally {
          req.off('close', onClose);
          req.unpipe(body);
          body.destroy();
        }
      });
    });
    res.status(204).end();
  });

  router.delete('/buckets/:namespace/:name/objects', async (req, res) => {
    await audited(req, 'object-delete', async () => {
      const credentials = await authorize(req, storageObjectDeletePermission);
      const key = readKey(req);
      const { ref, location } = await findBucket(req, credentials);
      await using(`delete from ${ref}`, async () =>
        (await connect(location, credentials)).delete(key),
      );
    });
    res.status(204).end();
  });

  router.get('/download/:namespace/:name', async (req, res) => {
    await audited(req, 'object-download', async () => {
      const credentials = await authorize(
        req,
        storageObjectReadPermission,
        true,
      );
      const key = readKey(req);
      const source = await findSource(req, credentials);
      const what = `read from ${source.ref}`;
      const { info, body } = await using(
        what,
        async () => {
          const opened = await source.open();
          const found = await opened.head(key);
          if (!found) {
            throw new NotFoundError('There is no such object');
          }
          return {
            info: found,
            body: req.method === 'HEAD' ? undefined : await opened.read(key),
          };
        },
        source,
      );
      res.set({
        // Always saved and never shown, so it can't run as a page of Backstage.
        'Content-Disposition': attachment(key),
        'Content-Type': info.contentType,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      });
      if (source.hasExactSize) {
        res.set('Content-Length', String(info.size));
      }
      if (!body) {
        res.end();
        return;
      }
      try {
        await pipeline(body, res);
      } catch (error) {
        // Too late to answer with an error. `pipeline` has ended the connection.
        logger.warn(`Failed to ${what}: ${error}`);
      }
    });
  });

  return router;
}
