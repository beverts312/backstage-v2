import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  CreatePageRequest,
  GetGrantsResponse,
  ListPagesQuery,
  ListPagesResponse,
  ListRevisionsResponse,
  Page,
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
  /** Lists the pages the user may see, sorted by title. */
  listPages(query?: ListPagesQuery): Promise<ListPagesResponse>;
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
}

/**
 * The API reference for {@link PagesApi}.
 *
 * @public
 */
export const pagesApiRef = createApiRef<PagesApi>({
  id: 'plugin.pages.api',
});
