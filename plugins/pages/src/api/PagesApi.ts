import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  CreatePageRequest,
  GetGrantsResponse,
  ListLabelsResponse,
  ListPagesQuery,
  ListPagesResponse,
  ListRevisionsResponse,
  Page,
  PageAsset,
  PageGrant,
  PageRevision,
  PageWithContent,
  SavePageContentRequest,
  UpdatePageRequest,
} from '@beverts312/backstage-plugin-pages-common';

/**
 * Reads and changes pages through the pages backend.
 *
 * @public
 */
export interface PagesApi {
  /**
   * Lists the pages the user may see, sorted by title unless `sort` says
   * otherwise.
   */
  listPages(query?: ListPagesQuery): Promise<ListPagesResponse>;
  /** Lists the labels pages can carry, and which the user may set. */
  listLabels(): Promise<ListLabelsResponse>;
  /**
   * Gets a page with the revision the user should see: the latest draft for
   * editors, otherwise the published revision.
   */
  getPage(pageId: string): Promise<PageWithContent>;
  /** Creates a draft page. */
  createPage(request: CreatePageRequest): Promise<PageWithContent>;
  /** Updates a page's metadata. */
  updatePage(pageId: string, request: UpdatePageRequest): Promise<Page>;
  /** Deletes a page that has no child pages. */
  deletePage(pageId: string): Promise<void>;
  /**
   * Saves new content as a draft revision. Fails with a 409 if
   * `baseRevisionId` is no longer the page's latest revision.
   */
  savePageContent(
    pageId: string,
    request: SavePageContentRequest,
  ): Promise<PageWithContent>;
  /** Publishes a revision, by default the latest. */
  publishPage(pageId: string, revisionId?: string): Promise<Page>;
  /** Returns the page to draft. */
  unpublishPage(pageId: string): Promise<Page>;
  /** Lists a page's revisions, newest first. */
  listRevisions(
    pageId: string,
    page?: { limit?: number; offset?: number },
  ): Promise<ListRevisionsResponse>;
  /** Gets one revision of a page, with its content. */
  getRevision(pageId: string, revisionId: string): Promise<PageRevision>;
  /** Saves a copy of an earlier revision as a new draft revision. */
  restoreRevision(
    pageId: string,
    revisionId: string,
    message?: string,
  ): Promise<PageWithContent>;
  /** Gets the roles granted on a page. */
  getGrants(pageId: string): Promise<GetGrantsResponse>;
  /** Replaces the roles granted on a page. */
  putGrants(pageId: string, grants: PageGrant[]): Promise<GetGrantsResponse>;
  /** The URL an uploaded asset is served from. */
  getAssetUrl(assetId: string): Promise<string>;
  /** Uploads a file to a page. Requires permission to edit the page. */
  uploadAsset(
    pageId: string,
    file: File,
    options?: UploadAssetOptions,
  ): Promise<PageAsset>;
  /**
   * Has the pages backend set the Backstage user cookie, which lets the
   * browser load asset URLs in `<img>` tags and links. Resolves to when the
   * cookie expires.
   */
  issueAssetCookie(): Promise<{ expiresAt: string }>;
}

/**
 * Options for {@link PagesApi.uploadAsset}.
 *
 * @public
 */
export interface UploadAssetOptions {
  /** Called as the file is sent, with the fraction sent so far, 0 to 1. */
  onProgress?: (fraction: number) => void;
  /** Cancels the upload, rejecting with an AbortError. */
  signal?: AbortSignal;
}

/**
 * The API reference for {@link PagesApi}.
 *
 * @public
 */
export const pagesApiRef = createApiRef<PagesApi>({
  id: 'plugin.pages.api',
});
