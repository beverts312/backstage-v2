import {
  CompoundEntityRef,
  DEFAULT_NAMESPACE,
  Entity,
} from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import {
  DiscoveryApi,
  FetchApi,
  createApiRef,
} from '@backstage/frontend-plugin-api';
import {
  MEDIA_PLUGIN_ID,
  MediaAssetChange,
  MediaAssetEditInfo,
  MediaImportInfo,
  MediaImportRequest,
  MediaImportResult,
  MediaStorageInfo,
  MediaStorageUsage,
  MediaWorkflowInfo,
  MediaWorkflowList,
  MediaWorkflowRunList,
} from '@beverts312/backstage-plugin-media-common';

/** Which asset, in the default namespace if there is none. @public */
export type MediaAssetName = Pick<CompoundEntityRef, 'name'> &
  Partial<Pick<CompoundEntityRef, 'namespace'>>;

/**
 * Why a file didn't load: it isn't there, its store can't be reached, or it is
 * fine, and so the browser can't play it.
 *
 * @public
 */
export type MediaFileProblem = 'missing' | 'unavailable' | 'unplayable';

/** Loads the files of media assets from the media backend. @public */
export interface MediaApi {
  /**
   * The URL of each file of an asset, by its place in `spec.files`. Browsers need the
   * user cookie to load them.
   */
  getFileUrls(
    entity: Entity,
    count: number,
  ): Promise<Array<{ url: string; downloadUrl: string }>>;
  /** Finds out why the browser couldn't load a file. */
  diagnose(url: string): Promise<MediaFileProblem>;
  /** Loads a small file, such as captions. */
  fetchFile(url: string): Promise<Blob>;
  /** What the YAML of an asset says, or where that is if it can't be changed here. */
  getEditInfo(asset: MediaAssetName): Promise<MediaAssetEditInfo>;
  /**
   * Changes the YAML of an asset. Fails with status 409 if it isn't as it was in
   * `version` any more. Gives the names of the fields that are different.
   */
  updateAsset(
    asset: MediaAssetName,
    version: string,
    change: MediaAssetChange,
  ): Promise<{ changed: string[]; commitUrl?: string }>;
  /** What to know before a file of a bucket is imported. Fails if none can be. */
  getImportInfo(bucketRef: string): Promise<MediaImportInfo>;
  /** Makes an asset of a file in a bucket. */
  importAsset(request: MediaImportRequest): Promise<MediaImportResult>;
  /** The workflows that the user may run on an asset, and their last runs. */
  getWorkflows(asset: MediaAssetName): Promise<MediaWorkflowList>;
  /** Starts one. Fails with status 409 if it is running for the asset already. */
  startWorkflow(asset: MediaAssetName, id: string): Promise<MediaWorkflowInfo>;
  /** The latest runs of workflows, for all assets that the user may edit. */
  getWorkflowRuns(): Promise<MediaWorkflowRunList>;
  /**
   * The runs of workflows for one asset, the newest first. Fails with status 403 for those
   * who may not edit it.
   */
  getAssetWorkflowRuns(
    asset: MediaAssetName,
    limit?: number,
  ): Promise<MediaWorkflowRunList>;
  /** The buckets that Backstage puts files of assets in. */
  getStorageInfo(): Promise<MediaStorageInfo>;
  /** How much the assets that the user may see have in each storage location. */
  getStorageUsage(): Promise<MediaStorageUsage>;
}

/** @public */
export const mediaApiRef = createApiRef<MediaApi>({
  id: 'plugin.media.api',
});

/** The default {@link MediaApi}. @public */
export class MediaClient implements MediaApi {
  private readonly discoveryApi: DiscoveryApi;
  private readonly fetchApi: FetchApi;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.discoveryApi = options.discoveryApi;
    this.fetchApi = options.fetchApi;
  }

  async getFileUrls(entity: Entity, count: number) {
    const { namespace = DEFAULT_NAMESPACE, name }: Partial<CompoundEntityRef> =
      entity.metadata;
    const baseUrl = await this.discoveryApi.getBaseUrl(MEDIA_PLUGIN_ID);
    const files = `${baseUrl}/assets/${encodeURIComponent(
      namespace,
    )}/${encodeURIComponent(name!)}/files`;
    return Array.from({ length: count }, (_, index) => ({
      url: `${files}/${index}`,
      downloadUrl: `${files}/${index}?download`,
    }));
  }

  async diagnose(url: string): Promise<MediaFileProblem> {
    try {
      const { ok, status } = await this.fetchApi.fetch(url, { method: 'HEAD' });
      if (ok) {
        return 'unplayable';
      }
      return status === 404 ? 'missing' : 'unavailable';
    } catch {
      return 'unavailable';
    }
  }

  async fetchFile(url: string): Promise<Blob> {
    const response = await this.fetchApi.fetch(url);
    if (!response.ok) {
      throw await ResponseError.fromResponse(response);
    }
    return response.blob();
  }

  getEditInfo(asset: MediaAssetName) {
    return this.fetchAsset<MediaAssetEditInfo>('details', asset);
  }

  updateAsset(
    asset: MediaAssetName,
    version: string,
    change: MediaAssetChange,
  ) {
    return this.fetchAsset<{ changed: string[]; commitUrl?: string }>(
      'details',
      asset,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version, change }),
      },
    );
  }

  getImportInfo(bucketRef: string) {
    return this.fetchJson<MediaImportInfo>(
      `imports?bucket=${encodeURIComponent(bucketRef)}`,
    );
  }

  importAsset(request: MediaImportRequest) {
    return this.fetchJson<MediaImportResult>('imports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
  }

  getWorkflows(asset: MediaAssetName) {
    return this.fetchAsset<MediaWorkflowList>('workflows', asset);
  }

  startWorkflow(asset: MediaAssetName, id: string) {
    return this.fetchAsset<MediaWorkflowInfo>(
      'workflows',
      asset,
      { method: 'POST' },
      `/${encodeURIComponent(id)}`,
    );
  }

  getWorkflowRuns() {
    return this.fetchJson<MediaWorkflowRunList>('workflow-runs');
  }

  getAssetWorkflowRuns(asset: MediaAssetName, limit?: number) {
    return this.fetchAsset<MediaWorkflowRunList>(
      'workflow-runs',
      asset,
      undefined,
      limit === undefined ? '' : `?limit=${limit}`,
    );
  }

  getStorageInfo() {
    return this.fetchJson<MediaStorageInfo>('storage');
  }

  getStorageUsage() {
    return this.fetchJson<MediaStorageUsage>('storage/usage');
  }

  private fetchAsset<T>(
    what: 'details' | 'workflows' | 'workflow-runs',
    { namespace = DEFAULT_NAMESPACE, name }: MediaAssetName,
    init?: RequestInit,
    rest: string = '',
  ): Promise<T> {
    return this.fetchJson(
      `${what}/${encodeURIComponent(namespace)}/${encodeURIComponent(
        name,
      )}${rest}`,
      init,
    );
  }

  private async fetchJson<T>(
    path: string,
    init: RequestInit = { method: 'GET' },
  ): Promise<T> {
    const baseUrl = await this.discoveryApi.getBaseUrl(MEDIA_PLUGIN_ID);
    const response = await this.fetchApi.fetch(`${baseUrl}/${path}`, init);
    if (!response.ok) {
      throw await ResponseError.fromResponse(response);
    }
    return response.json();
  }
}
