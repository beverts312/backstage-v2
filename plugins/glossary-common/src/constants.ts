/**
 * The ID of the glossary plugin, shared by its frontend and backend packages.
 *
 * @public
 */
export const GLOSSARY_PLUGIN_ID = 'glossary';

/**
 * The permission resource type for glossary terms.
 *
 * @public
 */
export const GLOSSARY_TERM_RESOURCE_TYPE = 'glossary-term';

/**
 * Maximum length of a term name.
 *
 * @public
 */
export const MAX_TERM_NAME_LENGTH = 200;

/**
 * Maximum length of a term definition, in characters of Markdown.
 *
 * @public
 */
export const MAX_TERM_DEFINITION_LENGTH = 20_000;

/**
 * Maximum length of a single alias.
 *
 * @public
 */
export const MAX_ALIAS_LENGTH = 100;

/**
 * Maximum number of aliases on a term.
 *
 * @public
 */
export const MAX_ALIASES_PER_TERM = 50;

/**
 * Maximum number of related terms on a term.
 *
 * @public
 */
export const MAX_RELATED_TERMS = 50;

/**
 * Maximum length of a change request comment or review comment.
 *
 * @public
 */
export const MAX_COMMENT_LENGTH = 2000;
