import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  ChangeRequest,
  ChangeRequestInput,
  GlossaryTerm,
  TermInput,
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
  /** Creates a term directly. Needs `glossary.term.create`. */
  createTerm(input: TermInput): Promise<GlossaryTerm>;
  /**
   * Replaces a term directly. Needs `glossary.term.update`. Fails with a 409
   * if `baseRevisionId` is no longer the term's current revision.
   */
  updateTerm(
    termRef: string,
    request: { term: TermInput; baseRevisionId: string },
  ): Promise<GlossaryTerm>;
  /** Deletes a term directly. Needs `glossary.term.delete`. */
  deleteTerm(termRef: string): Promise<void>;
  /** Proposes creating, changing or deleting a term. */
  createChangeRequest(input: ChangeRequestInput): Promise<ChangeRequest>;
  getChangeRequest(id: string): Promise<ChangeRequest>;
  /** Withdraws an open change request. Only its author may do this. */
  withdrawChangeRequest(id: string): Promise<ChangeRequest>;
}

/**
 * The API reference for {@link GlossaryApi}.
 *
 * @public
 */
export const glossaryApiRef = createApiRef<GlossaryApi>({
  id: 'plugin.glossary.api',
});
