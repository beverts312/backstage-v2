import { randomBytes } from 'crypto';
import { AuthService, LoggerService } from '@backstage/backend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import {
  ConflictError,
  InputError,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { entityToYaml } from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  getMediaFormat,
  MEDIA_ASSET_API_VERSION,
  MEDIA_ASSET_KIND,
  MediaImportInfo,
  MediaImportRequest,
  MediaImportResult,
} from '@beverts312/backstage-plugin-media-common';
import {
  MediaStore,
  MediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import { EntityBucket } from '../EntityBucket';
import { guard } from '../guard';
import { AutomaticRuns } from '../workflows/AutomaticRuns';
import { toEntityName } from './names';

/** How many names to try: `beach`, and then ones such as `beach-3f9a1c07`. */
const ATTEMPTS = 5;

const refOf = (name: string) =>
  stringifyEntityRef({ kind: MEDIA_ASSET_KIND, name });

/** Makes assets of files in the buckets and file systems of the catalog. Does not check permissions. */
export class MediaImporter {
  constructor(
    private readonly options: {
      auth: AuthService;
      catalog: CatalogService;
      /** Undefined if there is no `media.defaults.entityBucket`. */
      entities?: EntityBucket;
      logger: LoggerService;
      /** Undefined if there is no Temporal. */
      automaticRuns?: AutomaticRuns;
      /** Takes a file that has an asset now out of saved scans. */
      forget: (bucket: string, paths: string[]) => Promise<void>;
      stores: MediaStoresService;
    },
  ) {}

  /** Throws if nothing can be imported from the bucket. */
  async getInfo(bucket: string): Promise<MediaImportInfo> {
    const entities = this.getEntities();
    const { isPublic = false } = await this.open(bucket);
    await entities.check();
    return { isPublic, target: entities.describe('<name>') };
  }

  /**
   * The details and sharing have to be valid.
   *
   * @param user - The entity ref of who imports it.
   * @param workflows - The IDs of those to run on it, besides those that are automatic.
   */
  async import(
    request: MediaImportRequest,
    user: string,
    workflows: string[] = [],
  ): Promise<MediaImportResult> {
    const {
      bucket,
      path,
      details,
      relatedTo = [],
      sharing,
      capturedAt,
    } = request;
    const { logger } = this.options;
    const entities = this.getEntities();
    const format = getMediaFormat(path);
    if (!format) {
      throw new InputError('This is not a video, audio file or image');
    }
    const store = await this.open(bucket);
    if (store.isPublic && sharing.access?.readers) {
      throw new InputError(
        'The bucket is public, so the asset has to be for everyone',
      );
    }
    const file = await guard(logger, `look for ${path} in ${bucket}`, () =>
      store.head(path),
    );
    if (!file) {
      throw new NotFoundError('The file is not there any more');
    }

    const { title, description, tags, system } = details;
    const wanted =
      title ?? path.slice(path.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      const name = toEntityName(
        wanted,
        attempt > 1 ? randomBytes(4).toString('hex') : undefined,
      );
      if (await this.isTaken(name, entities)) {
        continue;
      }
      const text = entityToYaml({
        apiVersion: MEDIA_ASSET_API_VERSION,
        kind: MEDIA_ASSET_KIND,
        metadata: {
          name,
          ...(title && { title }),
          ...(description && { description }),
          ...(tags.length && { tags }),
        },
        spec: {
          type: format.type,
          owner: sharing.owner,
          ...(system && { system }),
          ...(relatedTo.length && { relatedTo: [...new Set(relatedTo)] }),
          ...(capturedAt && { capturedAt }),
          files: [
            {
              role: 'original',
              store: bucket,
              path,
              mimeType: format.mimeType,
              size: file.size,
            },
          ],
          ...(sharing.access && { access: sharing.access }),
        },
      });
      try {
        await entities.write(name, text, null);
      } catch (error) {
        if ((error as Error).name === 'ConflictError') {
          continue; // Someone else took it just now.
        }
        throw error;
      }
      try {
        await this.options.forget(bucket, [path]);
      } catch (error) {
        // The asset is there, and scans leave its file out once the catalog has it.
        logger.warn(`Could not take ${path} out of scans: ${error}`);
      }
      await this.options.automaticRuns?.add(
        ...([refOf(name), bucket, user, workflows] as const),
      );
      return { entityRef: refOf(name), source: entities.describe(name) };
    }
    throw new ConflictError(
      'Could not find a free name for the asset. Try again',
    );
  }

  private getEntities(): EntityBucket {
    const { entities } = this.options;
    if (!entities) {
      throw new InputError(
        'Backstage has no place for new assets. Set media.defaults.entityBucket in the app config',
      );
    }
    return entities;
  }

  private open(bucket: string): Promise<MediaStore> {
    const { logger, stores } = this.options;
    return guard(logger, `open ${bucket}`, () => stores.store(bucket), {
      showNotFound: true,
    });
  }

  /** Also by assets that the user can't see, without saying so. */
  private async isTaken(
    name: string,
    entities: EntityBucket,
  ): Promise<boolean> {
    const { auth, catalog, logger } = this.options;
    const credentials = await auth.getOwnServiceCredentials();
    let entity;
    try {
      entity = await catalog.getEntityByRef(refOf(name), { credentials });
    } catch (error) {
      logger.error(`Could not look for ${name} in the catalog: ${error}`);
      throw new ServiceUnavailableError(
        'Could not ask the catalog which names are free. Try again later.',
      );
    }
    return Boolean(entity) || (await entities.has(name));
  }
}
