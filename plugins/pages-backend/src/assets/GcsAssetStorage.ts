import { PageAsset } from '@beverts312/backstage-plugin-pages-common';
import { AssetStorage } from './AssetStorage';

/**
 * The part of a Google Cloud Storage bucket that {@link GcsAssetStorage}
 * uses, which `Bucket` from `@google-cloud/storage` satisfies.
 */
export interface GcsBucket {
  file(name: string): {
    save(
      data: Buffer,
      options: { contentType: string; resumable: boolean },
    ): Promise<void>;
    download(): Promise<[Buffer]>;
  };
}

/**
 * An {@link AssetStorage} that keeps bytes in a Google Cloud Storage bucket,
 * as one object per asset named `<prefix><asset id>`. Asset metadata stays in
 * the `page_assets` table, and every read goes through the pages backend, so
 * the bucket can stay private.
 */
export class GcsAssetStorage implements AssetStorage {
  constructor(
    private readonly bucket: GcsBucket,
    private readonly prefix: string,
  ) {}

  async put(asset: PageAsset, data: Buffer): Promise<void> {
    // Uploads are limited to `pages.assets.maxSize`, so one request is enough.
    await this.bucket.file(this.keyOf(asset)).save(data, {
      contentType: asset.mimeType,
      resumable: false,
    });
  }

  async get(asset: PageAsset): Promise<Buffer | undefined> {
    try {
      const [data] = await this.bucket.file(this.keyOf(asset)).download();
      return data;
    } catch (error) {
      if ((error as { code?: number }).code === 404) {
        return undefined;
      }
      throw error;
    }
  }

  private keyOf(asset: PageAsset): string {
    return `${this.prefix}${asset.id}`;
  }
}
