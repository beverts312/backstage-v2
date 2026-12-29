import { CompoundEntityRef } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import {
  createApiRef,
  DiscoveryApi,
  FetchApi,
} from '@backstage/frontend-plugin-api';
import {
  BucketUsage,
  STORAGE_PLUGIN_ID,
  StorageObjectList,
} from '@beverts312/backstage-plugin-storage-common';

/** The entity of a bucket. @public */
export type BucketName = Pick<CompoundEntityRef, 'namespace' | 'name'>;

/** Uses the objects of buckets in the catalog. @public */
export interface StorageApi {
  /** A page of what is directly in a folder. Needs `storage.object.read`. */
  listObjects(
    bucket: BucketName,
    folder: string,
    pageToken?: string,
  ): Promise<StorageObjectList>;
  /** Where the browser can save an object from. It needs the user cookie for that. */
  getDownloadUrl(bucket: BucketName, key: string): Promise<string>;
  /**
   * Stores a file. Fails with status 409 if there already is an object with that name,
   * unless `overwrite` is set. Needs `storage.object.write`.
   */
  uploadObject(
    bucket: BucketName,
    key: string,
    file: File,
    options?: { overwrite?: boolean },
  ): Promise<void>;
  /** Needs `storage.object.delete`. */
  deleteObject(bucket: BucketName, key: string): Promise<void>;
  /** Its size and about what that costs. Needs `storage.usage.read`. */
  getUsage(bucket: BucketName): Promise<BucketUsage>;
}

/** @public */
export const storageApiRef = createApiRef<StorageApi>({
  id: 'plugin.storage.api',
});

/** The default {@link StorageApi}. @public */
export class StorageClient implements StorageApi {
  private readonly discoveryApi: DiscoveryApi;
  private readonly fetchApi: FetchApi;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.discoveryApi = options.discoveryApi;
    this.fetchApi = options.fetchApi;
  }

  async listObjects(bucket: BucketName, folder: string, pageToken?: string) {
    const response = await this.request('GET', bucket, {
      ...(folder ? { prefix: folder } : {}),
      ...(pageToken ? { pageToken } : {}),
    });
    return (await response.json()) as StorageObjectList;
  }

  async getDownloadUrl({ namespace, name }: BucketName, key: string) {
    return this.url(['download', namespace, name], { key });
  }

  async uploadObject(
    bucket: BucketName,
    key: string,
    file: File,
    options: { overwrite?: boolean } = {},
  ) {
    await this.request(
      'PUT',
      bucket,
      { key, ...(options.overwrite ? { overwrite: 'true' } : {}) },
      {
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      },
    );
  }

  async deleteObject(bucket: BucketName, key: string) {
    await this.request('DELETE', bucket, { key });
  }

  async getUsage({ namespace, name }: BucketName) {
    const url = await this.url(['buckets', namespace, name, 'usage']);
    return (await (await this.fetch(url)).json()) as BucketUsage;
  }

  private async url(path: string[], query: Record<string, string> = {}) {
    const baseUrl = await this.discoveryApi.getBaseUrl(STORAGE_PLUGIN_ID);
    const search = new URLSearchParams(query).toString();
    return `${baseUrl}/${path.map(encodeURIComponent).join('/')}${
      search && `?${search}`
    }`;
  }

  private async request(
    method: string,
    { namespace, name }: BucketName,
    query: Record<string, string>,
    init: RequestInit = {},
  ): Promise<Response> {
    const url = await this.url(['buckets', namespace, name, 'objects'], query);
    return this.fetch(url, { ...init, method });
  }

  private async fetch(url: string, init?: RequestInit): Promise<Response> {
    const response = await this.fetchApi.fetch(url, init);
    if (!response.ok) {
      throw await ResponseError.fromResponse(response);
    }
    return response;
  }
}
