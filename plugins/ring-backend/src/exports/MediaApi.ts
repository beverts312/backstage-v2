import {
  AuthService,
  BackstageCredentials,
  DiscoveryService,
} from '@backstage/backend-plugin-api';
import { parseEntityRef } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import {
  MediaImportInfo,
  MediaImportRequest,
  MediaImportResult,
} from '@beverts312/backstage-plugin-media-common';

/** Imports files with the media backend, as a user, so that it checks what they may do. */
export class MediaApi {
  constructor(
    private readonly options: {
      auth: AuthService;
      discovery: DiscoveryService;
    },
  ) {}

  async getImportInfo(
    bucket: string,
    credentials: BackstageCredentials,
  ): Promise<MediaImportInfo> {
    const path = `/imports?bucket=${encodeURIComponent(bucket)}`;
    return (await this.fetch(path, credentials)).json();
  }

  async importAsset(
    request: MediaImportRequest,
    credentials: BackstageCredentials,
  ): Promise<MediaImportResult> {
    return (await this.fetch('/imports', credentials, request)).json();
  }

  async startWorkflow(
    assetRef: string,
    id: string,
    credentials: BackstageCredentials,
  ): Promise<void> {
    const { namespace, name } = parseEntityRef(assetRef);
    const path = [namespace, name, id].map(encodeURIComponent).join('/');
    await this.fetch(`/workflows/${path}`, credentials, {});
  }

  private async fetch(
    path: string,
    onBehalfOf: BackstageCredentials,
    body?: object,
  ): Promise<Response> {
    const { auth, discovery } = this.options;
    const { token } = await auth.getPluginRequestToken({
      onBehalfOf,
      targetPluginId: 'media',
    });
    const response = await fetch(
      `${await discovery.getBaseUrl('media')}${path}`,
      {
        method: body ? 'POST' : 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body && { 'Content-Type': 'application/json' }),
        },
        ...(body && { body: JSON.stringify(body) }),
      },
    );
    if (!response.ok) {
      throw await ResponseError.fromResponse(response);
    }
    return response;
  }
}
