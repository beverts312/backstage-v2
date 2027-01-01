import { AuthService, LoggerService } from '@backstage/backend-plugin-api';
import { InputError, NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  getMediaFormat,
  MediaImportInfo,
  MediaImportRequest,
  MediaImportResult,
} from '@beverts312/backstage-plugin-media-common';
import {
  MediaStore,
  MediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import { addEntity, requireEntityBucket } from '../addEntity';
import { EntityBucket } from '../EntityBucket';
import { guard } from '../guard';
import { AutomaticRuns } from '../workflows/AutomaticRuns';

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
    const { auth, catalog, logger } = this.options;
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
    const result = await addEntity(
      { auth, catalog, entities, logger },
      'asset',
      {
        title: wanted,
        metadata: {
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
      },
    );
    try {
      await this.options.forget(bucket, [path]);
    } catch (error) {
      // The asset is there, and scans leave its file out once the catalog has it.
      logger.warn(`Could not take ${path} out of scans: ${error}`);
    }
    await this.options.automaticRuns?.add(
      result.entityRef,
      bucket,
      user,
      workflows,
    );
    return result;
  }

  private getEntities(): EntityBucket {
    return requireEntityBucket(this.options.entities, 'asset');
  }

  private open(bucket: string): Promise<MediaStore> {
    const { logger, stores } = this.options;
    return guard(logger, `open ${bucket}`, () => stores.store(bucket), {
      showNotFound: true,
    });
  }
}
