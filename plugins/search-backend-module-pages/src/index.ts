/**
 * Indexes published pages for Backstage search.
 *
 * @packageDocumentation
 */

export { searchModulePagesCollator as default } from './module';
export {
  PagesCollatorFactory,
  PAGES_SEARCH_TYPE,
} from './collators/PagesCollatorFactory';
export type { PageDocument } from './collators/PagesCollatorFactory';
