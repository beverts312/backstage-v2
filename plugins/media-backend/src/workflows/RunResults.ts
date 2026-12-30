import { LoggerService } from '@backstage/backend-plugin-api';
import { DEFAULT_NAMESPACE, Entity } from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import {
  isRestricted,
  MediaFile,
  MediaFileRole,
  MediaRunMetadata,
} from '@beverts312/backstage-plugin-media-common';
import {
  getMediaEntityPath,
  MediaDefaults,
  MediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import { randomUUID } from 'crypto';
import { createReadStream, createWriteStream } from 'fs';
import { rm, stat } from 'fs/promises';
import { join, posix } from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { Fields } from '../edit/fields';
import { MediaEditor } from '../edit/MediaEditor';
import { guard } from '../guard';

/** What workers can make, with the extension of each. */
const EXTENSIONS: Record<string, string> = {
  'application/json': 'json',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'text/plain': 'txt',
  'text/vtt': 'vtt',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

/** A file that a worker made, besides what it is in. */
export type Output = Pick<
  MediaFile,
  'role' | 'label' | 'mimeType' | 'codec' | 'width' | 'height'
>;

const isSame = (a: Pick<MediaFile, 'store' | 'path'>, b: typeof a) =>
  a.store === b.store && a.path === b.path;

/** Puts what workers make in buckets and in the YAML of assets. No access checks. */
export class RunResults {
  constructor(
    private readonly options: {
      defaults: MediaDefaults;
      editor: MediaEditor;
      logger: LoggerService;
      stores: MediaStoresService;
      /** Files are here until they are in their bucket. */
      workDir: string;
    },
  ) {}

  /** Replaces what an earlier run made with the same role and label, and nothing else. */
  async addFile(
    entity: Entity,
    output: Output,
    body: Readable,
    user: string,
  ): Promise<MediaFile> {
    const { defaults, editor, logger, stores, workDir } = this.options;
    const { role, label, mimeType } = output;
    const extension = Object.hasOwn(EXTENSIONS, mimeType)
      ? EXTENSIONS[mimeType]
      : undefined;
    if (!extension) {
      throw new InputError(`Files of type ${mimeType} can't be added`);
    }
    const store = this.placeFor(role, defaults);
    const folder = this.folderOf(entity);
    const slug = label
      ?.toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    if (label && !slug) {
      throw new InputError('The label needs a letter or digit');
    }
    const stem = `${folder}/${role}${slug ? `-${slug}` : ''}`;
    const path = `${stem}.${extension}`;

    const bucket = await guard(logger, `open ${store}`, () =>
      stores.store(store),
    );
    if (bucket.isPublic && isRestricted((entity.spec ?? {}) as object)) {
      throw new InputError(
        `${store} is public, and only some people may see this asset`,
      );
    }

    // First all of it, as sending it to a bucket can take longer than a request may.
    const file = join(workDir, `media-upload-${randomUUID()}`);
    try {
      await pipeline(body, createWriteStream(file, { flags: 'wx' }));
      const { size } = await stat(file);
      if (!size) {
        throw new InputError('The file is empty');
      }
      const made: MediaFile = {
        role,
        ...(label && { label }),
        store,
        path,
        mimeType,
        size,
        ...(output.width && { width: output.width }),
        ...(output.height && { height: output.height }),
        ...(output.codec && { codec: output.codec }),
      };
      const isOlder = (other: MediaFile) =>
        other.role === role &&
        other.label === label &&
        other.store === store &&
        other.path.startsWith(`${stem}.`);
      const place = (files: MediaFile[]) => {
        if (files.some(other => isSame(other, made) && !isOlder(other))) {
          throw new InputError(`The asset has another file at ${path}`);
        }
        return files.findIndex(isOlder);
      };
      // Before it is replaced.
      place(((entity.spec as any)?.files ?? []) as MediaFile[]);
      await guard(logger, `write ${path} to ${store}`, async () => {
        try {
          await bucket.put(path, createReadStream(file), {
            contentType: mimeType,
          });
        } catch (error) {
          if ((error as Error).name === 'ObjectTooLargeError') {
            throw new InputError(
              'The result is bigger than storage.maxUploadBytes in the app config allows',
            );
          }
          throw error;
        }
      });
      await editor.updateSpec(
        entity,
        ({ files }, written) => {
          const index = place(files);
          const next = [...written.files];
          next.splice(index < 0 ? next.length : index, index < 0 ? 0 : 1, made);
          return { files: next };
        },
        user,
      );
      return made;
    } finally {
      await rm(file, { force: true });
    }
  }

  async setMetadata(
    entity: Entity,
    { file, duration, capturedAt, metadata }: MediaRunMetadata,
    user: string,
  ): Promise<void> {
    await this.options.editor.updateSpec(
      entity,
      ({ files }, written) => {
        const index = files.findIndex(other => isSame(other, file));
        if (index < 0) {
          throw new InputError('The asset no longer has this file');
        }
        const next: Fields[] = [...written.files];
        const { size, width, height, codec, sha256 } = file;
        // As it is written, such as with a store without its namespace.
        next[index] = JSON.parse(
          JSON.stringify({
            ...next[index],
            ...{ size, width, height, codec, sha256 },
          }),
        );
        return {
          files: next,
          ...(duration !== undefined && { duration }),
          ...(capturedAt !== undefined &&
            written.capturedAt === undefined && { capturedAt }),
          metadata,
        };
      },
      user,
    );
  }

  private placeFor(role: MediaFileRole, defaults: MediaDefaults): string {
    const store =
      role === 'thumbnail' ? defaults.thumbnailBucket : defaults.proxyBucket;
    if (!store) {
      throw new InputError(
        'Backstage has no place for this. Set media.defaults in the app config',
      );
    }
    return store;
  }

  /** Where the YAML of the asset is, or would be. */
  private folderOf({ metadata }: Entity): string {
    if ((metadata.namespace ?? DEFAULT_NAMESPACE) !== DEFAULT_NAMESPACE) {
      // The folder has only the name, so two assets would share it.
      throw new InputError(
        `Files can only be added to assets in the namespace ${DEFAULT_NAMESPACE}`,
      );
    }
    return posix.dirname(getMediaEntityPath(metadata.name));
  }
}
