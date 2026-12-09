import { PageContent } from './schema';

/**
 * The content of a new, empty page. Treat as read-only; copy before editing.
 *
 * @public
 */
export const EMPTY_PAGE_CONTENT: PageContent = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
};
