import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  GlossaryTerm,
  TermList,
  TermRevisionList,
} from '@internal/backstage-plugin-glossary-common';

/** Filters for listing terms. Unset filters match every term. */
export interface ListTermsQuery {
  /** Text matched against names, aliases and definitions. */
  q?: string;
  /** A letter `a`–`z`, or `#` for names that do not start with one. */
  letter?: string;
  /** Only terms owned by this user or group entity ref. */
  ownerRef?: string;
  limit?: number;
  offset?: number;
}

/**
 * Reads glossary terms from the glossary backend.
 *
 * @public
 */
export interface GlossaryApi {
  /** Lists terms sorted by name. */
  listTerms(query?: ListTermsQuery): Promise<TermList>;
  /** Gets a term by its ID or slug. */
  getTerm(termRef: string): Promise<GlossaryTerm>;
  /** Lists a term's revisions, newest first. */
  listTermRevisions(
    termRef: string,
    page?: { limit?: number; offset?: number },
  ): Promise<TermRevisionList>;
}

/**
 * The API reference for {@link GlossaryApi}.
 *
 * @public
 */
export const glossaryApiRef = createApiRef<GlossaryApi>({
  id: 'plugin.glossary.api',
});
