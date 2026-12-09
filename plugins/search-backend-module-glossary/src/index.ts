/**
 * Indexes glossary terms for Backstage search.
 *
 * @packageDocumentation
 */

export { searchModuleGlossaryCollator as default } from './module';
export {
  GlossaryCollatorFactory,
  GLOSSARY_SEARCH_TYPE,
} from './collators/GlossaryCollatorFactory';
export type { GlossaryTermDocument } from './collators/GlossaryCollatorFactory';
