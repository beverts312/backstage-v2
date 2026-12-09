import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  ChangeRequest,
  ChangeRequestInput,
  ChangeRequestList,
  ChangeRequestStatus,
  GlossaryTerm,
  TermImportResult,
  TermInput,
  TermList,
  TermRevision,
  TermRevisionList,
} from '@beverts312/backstage-plugin-glossary-common';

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
 * Filters for {@link GlossaryApi.listChangeRequests}.
 *
 * @public
 */
export interface ListChangeRequestsQuery {
  status?: ChangeRequestStatus;
  termId?: string;
  authorRef?: string;
  reviewable?: boolean;
  limit?: number;
  offset?: number;
}

/**
 * Reads and changes glossary terms and change requests through the
 * glossary backend.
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
   * Creates and updates terms from a CSV file. Needs `glossary.term.create`.
   * With `dryRun`, reports what the import would do without writing it.
   */
  importTerms(
    csv: string,
    options?: { dryRun?: boolean },
  ): Promise<TermImportResult>;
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
  /**
   * Lists change requests, newest first. With `reviewable`, only the open
   * requests the signed-in user may review.
   */
  listChangeRequests(
    query?: ListChangeRequestsQuery,
  ): Promise<ChangeRequestList>;
  /** Gets one revision of a term. */
  getTermRevision(termRef: string, revisionId: string): Promise<TermRevision>;
  /**
   * Approves an open change request and applies it. Fails with a 409 if the
   * term changed since the request's base revision, or a name now collides.
   */
  approveChangeRequest(id: string, comment?: string): Promise<ChangeRequest>;
  /** Rejects an open change request, with a comment for its author. */
  rejectChangeRequest(id: string, comment: string): Promise<ChangeRequest>;
}

/**
 * The API reference for {@link GlossaryApi}.
 *
 * @public
 */
export const glossaryApiRef = createApiRef<GlossaryApi>({
  id: 'plugin.glossary.api',
});
