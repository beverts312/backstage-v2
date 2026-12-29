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
import { MEDIA_PLUGIN_ID } from '@beverts312/backstage-plugin-media-common';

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
}
