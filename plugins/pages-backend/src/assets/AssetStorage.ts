import { PageAsset } from '@beverts312/backstage-plugin-pages-common';
import { Knex } from 'knex';

/**
 * Keeps the bytes of uploaded page assets. Asset metadata lives in the
 * `page_assets` table; an implementation that keeps the bytes elsewhere,
 * such as an object store, can key them by the asset's ID.
 *
 * @public
 */
export interface AssetStorage {
  /** Stores the bytes of an asset whose metadata row already exists. */
  put(asset: PageAsset, data: Buffer): Promise<void>;
  /** The bytes of an asset, or undefined if none are stored. */
  get(asset: PageAsset): Promise<Buffer | undefined>;
}

/** An {@link AssetStorage} that keeps bytes in the `page_assets.data` column. */
export class DatabaseAssetStorage implements AssetStorage {
  constructor(private readonly knex: Knex) {}

  async put(asset: PageAsset, data: Buffer): Promise<void> {
    const updated = await this.knex('page_assets')
      .where({ id: asset.id })
      .update({ data });
    if (updated === 0) {
      throw new Error(`Asset ${asset.id} has no metadata row`);
    }
  }

  async get(asset: PageAsset): Promise<Buffer | undefined> {
    const row = await this.knex('page_assets')
      .where({ id: asset.id })
      .first('data');
    if (!row?.data) {
      return undefined;
    }
    return Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
  }
}
