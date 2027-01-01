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
  MediaCollectionRequest,
  MediaCollectionResult,
  MediaImportInfo,
  MediaImportJob,
  MediaImportJobFile,
  MediaImportJobFileList,
  MediaImportJobList,
  MediaImportJobRequest,
  MediaImportRequest,
  MediaImportResult,
  MediaAssetType,
  MediaScan,
  MediaScanFileList,
  MediaScanList,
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
  /** Creates a collection, without assets. The catalog may take some seconds to have it. */
  createCollection(
    request: MediaCollectionRequest,
  ): Promise<MediaCollectionResult>;
  /** What to know before a file of a bucket is imported. Fails if none can be. */
  getImportInfo(bucketRef: string): Promise<MediaImportInfo>;
  /** Makes an asset of a file in a bucket. */
  importAsset(request: MediaImportRequest): Promise<MediaImportResult>;
  /**
   * Makes assets of many files in a bucket, in the background. Leaves out those that another
   * import still has to do, and fails with status 409 if there are no others.
   */
  startImportJob(request: MediaImportJobRequest): Promise<MediaImportJob>;
  /** The user's latest imports of many files. */
  getImportJobs(): Promise<MediaImportJobList>;
  getImportJob(id: string): Promise<MediaImportJob>;
  /** What became of the files of an import. */
  getImportJobFiles(
    id: string,
    options?: MediaImportJobFilesOptions,
  ): Promise<MediaImportJobFileList>;
  /** Stops an import after the file that it is at. */
  stopImportJob(id: string): Promise<MediaImportJob>;
  /** The workflows that the user may run on an asset, and their last runs. */
  getWorkflows(asset: MediaAssetName): Promise<MediaWorkflowList>;
  /** Starts one. Fails with status 409 if it is running for the asset already. */
  startWorkflow(asset: MediaAssetName, id: string): Promise<MediaWorkflowInfo>;
  /** The latest runs of workflows, for all assets that the user may edit. */
  getWorkflowRuns(limit?: number): Promise<MediaWorkflowRunList>;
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
  /**
   * Looks for media files without an asset, in the background. Gives the scan that is running
   * for the same folder, if there is one.
   *
   * @param folder - Empty for all of the bucket, or else ends in `/`.
   */
  startScan(bucketRef: string, folder: string): Promise<MediaScan>;
  /** The latest scans of everyone. */
  getScans(): Promise<MediaScanList>;
  getScan(id: string): Promise<MediaScan>;
  /** What a scan found, by path. */
  getScanFiles(
    id: string,
    options?: MediaScanFilesOptions,
  ): Promise<MediaScanFileList>;
  /** Stops a scan. What it found stays. */
  stopScan(id: string): Promise<MediaScan>;
}

/** Which files of an import to get. @public */
export interface MediaImportJobFilesOptions {
  /** The `nextAfter` of the page before. */
  after?: number;
  /** From 1 to 1000. Defaults to 200. */
  limit?: number;
  state?: MediaImportJobFile['state'];
}

/** Which files of a scan to get. @public */
export interface MediaScanFilesOptions {
  /** The `nextAfter` of the page before. */
  after?: string;
  /** From 1 to 1000. Defaults to 200. */
  limit?: number;
  type?: MediaAssetType;
  /** Only files with this in their path. */
  search?: string;
}

/** @public */
export const mediaApiRef = createApiRef<MediaApi>({
  id: 'plugin.media.api',
});

function toQuery(options: object): URLSearchParams {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(options)) {
    if (value !== undefined) {
      query.set(name, String(value));
    }
  }
  return query;
}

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

  createCollection(request: MediaCollectionRequest) {
    return this.fetchJson<MediaCollectionResult>('collections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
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

  startImportJob(request: MediaImportJobRequest) {
    return this.fetchJson<MediaImportJob>('import-jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
  }

  getImportJobs() {
    return this.fetchJson<MediaImportJobList>('import-jobs');
  }

  getImportJob(id: string) {
    return this.fetchJson<MediaImportJob>(
      `import-jobs/${encodeURIComponent(id)}`,
    );
  }

  getImportJobFiles(id: string, options: MediaImportJobFilesOptions = {}) {
    return this.fetchJson<MediaImportJobFileList>(
      `import-jobs/${encodeURIComponent(id)}/files?${toQuery(options)}`,
    );
  }

  stopImportJob(id: string) {
    return this.fetchJson<MediaImportJob>(
      `import-jobs/${encodeURIComponent(id)}/stop`,
      { method: 'POST' },
    );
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

  getWorkflowRuns(limit?: number) {
    return this.fetchJson<MediaWorkflowRunList>(
      `workflow-runs${limit === undefined ? '' : `?limit=${limit}`}`,
    );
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

  startScan(bucket: string, folder: string) {
    return this.fetchJson<MediaScan>('scans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bucket, folder }),
    });
  }

  getScans() {
    return this.fetchJson<MediaScanList>('scans');
  }

  getScan(id: string) {
    return this.fetchJson<MediaScan>(`scans/${encodeURIComponent(id)}`);
  }

  getScanFiles(id: string, options: MediaScanFilesOptions = {}) {
    return this.fetchJson<MediaScanFileList>(
      `scans/${encodeURIComponent(id)}/files?${toQuery(options)}`,
    );
  }

  stopScan(id: string) {
    return this.fetchJson<MediaScan>(`scans/${encodeURIComponent(id)}/stop`, {
      method: 'POST',
    });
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
