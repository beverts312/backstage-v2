/**
 * The plugin ID shared by the pages frontend and backend plugins.
 *
 * @public
 */
export const PAGES_PLUGIN_ID = 'pages';

/**
 * The permission resource type for pages.
 *
 * @public
 */
export const PAGES_PAGE_RESOURCE_TYPE = 'pages-page';

/**
 * Maximum nesting depth of a page's content document.
 *
 * @public
 */
export const MAX_CONTENT_DEPTH = 32;

/**
 * Maximum length of a page slug.
 *
 * @public
 */
export const MAX_SLUG_LENGTH = 100;

/**
 * Maximum length of a page title.
 *
 * @public
 */
export const MAX_TITLE_LENGTH = 200;

/**
 * Maximum length of a revision message.
 *
 * @public
 */
export const MAX_REVISION_MESSAGE_LENGTH = 500;

/**
 * Maximum number of access grants on a single page.
 *
 * @public
 */
export const MAX_GRANTS_PER_PAGE = 200;

/**
 * Maximum number of nodes in a page's content document.
 *
 * @public
 */
export const MAX_CONTENT_NODES = 50_000;

/**
 * Asset types that are shown as images: raster formats browsers render
 * without running scripts. Other assets are offered as downloads.
 *
 * @public
 */
export const INLINE_ASSET_MIME_TYPES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
];

/**
 * Maximum length of a page label.
 *
 * @public
 */
export const MAX_LABEL_LENGTH = 40;

/**
 * Maximum number of labels on a page.
 *
 * @public
 */
export const MAX_LABELS_PER_PAGE = 20;
