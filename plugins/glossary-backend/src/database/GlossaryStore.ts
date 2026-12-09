import { isDatabaseConflictError } from '@backstage/backend-plugin-api';
import {
  ConflictError,
  InputError,
  NotAllowedError,
  NotFoundError,
} from '@backstage/errors';
import {
  ChangeRequest,
  ChangeRequestAction,
  ChangeRequestList,
  ChangeRequestStatus,
  GlossaryImportRow,
  GlossaryTerm,
  MAX_RELATED_TERMS,
  RelatedTermRef,
  TermAlias,
  TermImportError,
  TermImportResult,
  TermImportRow,
  TermInput,
  TermList,
  TermRevision,
  TermRevisionList,
  normalizeTermName,
} from '@beverts312/backstage-plugin-glossary-common';
import { randomUUID } from 'node:crypto';
import { Knex } from 'knex';
import { GlossaryTermAccess } from '../permissions';
import { slugify } from './slugify';
import { applyTermAccess } from './termAccess';

const DEFAULT_LIST_LIMIT = 100;
const MAX_LIST_LIMIT = 500;

const TERMS = 'glossary_terms';
const ALIASES = 'glossary_term_aliases';
const RELATIONS = 'glossary_term_relations';
const REVISIONS = 'glossary_term_revisions';
const CHANGE_REQUESTS = 'glossary_change_requests';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');

/**
 * Slugs that name frontend routes under `/glossary`, such as `/glossary/new`,
 * and so can never be a term's slug.
 */
export const RESERVED_SLUGS = ['new', 'change-requests', 'reviews', 'import'];

/**
 * Thrown when a term's name or alias is already the name or an alias of
 * another live term.
 */
export class TermNameConflictError extends ConflictError {
  constructor(
    readonly alias: string,
    readonly conflictingTerm: RelatedTermRef,
  ) {
    super(
      `'${alias}' is already the name or an alias of the term '${conflictingTerm.name}'`,
    );
  }
}

/** Who made a change, and how it was approved. */
export interface TermChangeAuthor {
  /** The user who wrote the change. */
  authorRef: string;
  /** The reviewer, when the change came from an approved change request. */
  approvedBy?: string | null;
  changeRequestId?: string | null;
}

/** Options for creating a term together with its first revision. */
export interface CreateTermOptions extends TermChangeAuthor {
  /** Validated term content, as produced by `termInputSchema`. */
  input: TermInput;
  /** Defaults to a slug derived from the name, made unique with a suffix. */
  slug?: string;
}

/** Options for replacing a term's content. */
export interface UpdateTermOptions extends TermChangeAuthor {
  /** Validated term content, as produced by `termInputSchema`. */
  input: TermInput;
  /** The revision the change was based on; must be the current revision. */
  baseRevisionId: string;
}

/** Options for deleting a term. */
export interface DeleteTermOptions {
  /** If set, the delete fails unless this is the current revision. */
  baseRevisionId?: string;
}

/** Options for importing terms. */
export interface ImportTermsOptions {
  /** Rows validated by `parseGlossaryCsv`, so with no clashes between them. */
  rows: GlossaryImportRow[];
  /** The user running the import, recorded as the author of each revision. */
  authorRef: string;
  /** Check and report the import, then roll it back. */
  dryRun?: boolean;
}

/** Filters for listing terms. Unset filters match every term. */
export interface ListTermsOptions {
  /**
   * Text to search for: matched against names and aliases after
   * normalisation, and against the definition ignoring case.
   */
  q?: string;
  /** A letter `a`–`z`, or `#` for names that do not start with one. */
  letter?: string;
  ownerRef?: string;
  /** The terms the caller may read. Defaults to all of them. */
  access?: GlossaryTermAccess;
  limit?: number;
  offset?: number;
}

/** Pagination options for listing revisions. */
export interface ListRevisionsOptions {
  limit?: number;
  offset?: number;
}

/**
 * Persistence for glossary terms and their revisions. Every create and update
 * writes a revision. Deleted terms are soft-deleted and treated as missing by
 * every method; their names, aliases and slug become free for reuse.
 */
export interface GlossaryStore {
  createTerm(options: CreateTermOptions): Promise<GlossaryTerm>;
  getTerm(id: string): Promise<GlossaryTerm | undefined>;
  /** Gets live terms by id, in the order given; missing ones are undefined. */
  getTermsByIds(ids: string[]): Promise<Array<GlossaryTerm | undefined>>;
  getTermBySlug(slug: string): Promise<GlossaryTerm | undefined>;
  /** Lists terms sorted by name. */
  listTerms(options?: ListTermsOptions): Promise<TermList>;
  updateTerm(id: string, options: UpdateTermOptions): Promise<GlossaryTerm>;
  deleteTerm(id: string, options?: DeleteTermOptions): Promise<void>;
  /**
   * Creates and updates terms in one transaction. A row whose name matches a
   * live term's name updates it; other rows create terms. Related terms are
   * named, and resolved against the rows and the existing terms. Relations
   * are symmetric, so a term is related to every row that names it, and an
   * updated term keeps its relations to terms not in the import.
   *
   * Each term whose content changed gets one revision. If any row fails,
   * or for a dry run, nothing is written.
   */
  importTerms(options: ImportTermsOptions): Promise<TermImportResult>;
  /** Lists a term's revisions, newest first. */
  listRevisions(
    termId: string,
    options?: ListRevisionsOptions,
  ): Promise<TermRevisionList>;
  getRevision(
    termId: string,
    revisionId: string,
  ): Promise<TermRevision | undefined>;

  /**
   * Records a proposal. Update and delete requests must be based on the
   * term's current revision, and an author may have only one open request
   * per term. Proposed names are checked against other terms up front.
   */
  createChangeRequest(
    options: CreateChangeRequestOptions,
  ): Promise<ChangeRequest>;
  getChangeRequest(id: string): Promise<ChangeRequest | undefined>;
  /** Lists change requests, newest first. */
  listChangeRequests(
    options?: ListChangeRequestsOptions,
  ): Promise<ChangeRequestList>;
  /**
   * Applies an open request to its term and marks it approved, in one
   * transaction. The revision written records the request, its author and
   * the reviewer. Fails without changes if the request is no longer open,
   * its base revision is stale, or its names now collide.
   */
  approveChangeRequest(
    id: string,
    options: ReviewChangeRequestOptions,
  ): Promise<ChangeRequest>;
  rejectChangeRequest(
    id: string,
    options: ReviewChangeRequestOptions,
  ): Promise<ChangeRequest>;
  /** Withdraws an open request. Only its author may do this. */
  withdrawChangeRequest(
    id: string,
    options: { authorRef: string },
  ): Promise<ChangeRequest>;
}

/** Options for proposing a change to a term. */
export interface CreateChangeRequestOptions {
  action: ChangeRequestAction;
  termId?: string;
  /** Validated term content, as produced by `termInputSchema`. */
  proposed?: TermInput;
  baseRevisionId?: string;
  comment?: string;
  authorRef: string;
}

/** Filters for listing change requests. Unset filters match every request. */
export interface ListChangeRequestsOptions {
  status?: ChangeRequestStatus;
  termId?: string;
  authorRef?: string;
  /**
   * The terms the caller may read. Requests for other terms, deleted ones
   * included, are left out; requests for new terms are always kept.
   * Defaults to all terms.
   */
  readAccess?: GlossaryTermAccess;
  /**
   * Only open requests this user may review: not their own, and either on a
   * live term in `termAccess` or, with `newTerms`, for a new term.
   */
  reviewableBy?: {
    userEntityRef: string;
    termAccess: GlossaryTermAccess;
    newTerms: boolean;
  };
  limit?: number;
  offset?: number;
}

/** The reviewer's details when approving or rejecting a change request. */
export interface ReviewChangeRequestOptions {
  reviewerRef: string;
  comment?: string;
}

type DbTimestamp = Date | string | number;

type ChangeRequestRow = {
  id: string;
  term_id: string | null;
  action: ChangeRequestAction;
  proposed: string | null;
  base_revision_id: string | null;
  status: ChangeRequestStatus;
  author_ref: string;
  comment: string | null;
  reviewer_ref: string | null;
  review_comment: string | null;
  created_at: DbTimestamp;
  updated_at: DbTimestamp;
  resolved_at: DbTimestamp | null;
};

type TermRow = {
  id: string;
  slug: string;
  name: string;
  normalized_name: string;
  definition: string;
  owner_ref: string;
  current_revision_id: string | null;
  created_by: string;
  created_at: DbTimestamp;
  updated_at: DbTimestamp;
  deleted_at: DbTimestamp | null;
};

type AliasKind = 'name' | TermAlias['kind'];

type AliasRow = {
  term_id: string;
  alias: string;
  kind: AliasKind;
  normalized_alias: string;
  position: number;
};

type RelationRow = {
  term_id: string;
  related_term_id: string;
};

type RevisionRow = {
  id: string;
  term_id: string;
  snapshot: string;
  author_ref: string;
  approved_by: string | null;
  change_request_id: string | null;
  created_at: DbTimestamp;
};

function toDate(value: DbTimestamp): Date {
  return value instanceof Date ? value : new Date(value);
}

function toIso(value: DbTimestamp): string {
  return toDate(value).toISOString();
}

function toRevision(row: RevisionRow): TermRevision {
  return {
    id: row.id,
    termId: row.term_id,
    snapshot: JSON.parse(row.snapshot) as TermInput,
    authorRef: row.author_ref,
    approvedBy: row.approved_by,
    changeRequestId: row.change_request_id,
    createdAt: toIso(row.created_at),
  };
}

function clampLimit(limit: number | undefined): number {
  if (limit === undefined) {
    return DEFAULT_LIST_LIMIT;
  }
  return Math.max(0, Math.min(Math.floor(limit), MAX_LIST_LIMIT));
}

function clampOffset(offset: number | undefined): number {
  return Math.max(0, Math.floor(offset ?? 0));
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, char => `\\${char}`);
}

function toChangeRequest(row: ChangeRequestRow): ChangeRequest {
  return {
    id: row.id,
    termId: row.term_id,
    action: row.action,
    proposed: row.proposed ? (JSON.parse(row.proposed) as TermInput) : null,
    baseRevisionId: row.base_revision_id,
    status: row.status,
    authorRef: row.author_ref,
    comment: row.comment,
    reviewerRef: row.reviewer_ref,
    reviewComment: row.review_comment,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

/** Term content with exactly the TermInput fields, for storing as JSON. */
function snapshotOf(input: TermInput): TermInput {
  return {
    name: input.name,
    definition: input.definition,
    aliases: input.aliases.map(({ alias, kind }) => ({ alias, kind })),
    relatedTermIds: [...input.relatedTermIds],
    ownerRef: input.ownerRef,
  };
}

function openRequestConflict(termId?: string, requestId?: string) {
  return new ConflictError(
    requestId
      ? `You already have an open change request (${requestId}) for term ${termId}`
      : 'You already have an open change request for this term',
  );
}

/** The name and aliases of a term, as rows of the aliases table. */
function aliasRows(termId: string, input: TermInput): AliasRow[] {
  const entries: Array<{ alias: string; kind: AliasKind }> = [
    { alias: input.name, kind: 'name' },
    ...input.aliases,
  ];
  return entries.map(({ alias, kind }, position) => ({
    term_id: termId,
    alias,
    kind,
    normalized_alias: normalizeTermName(alias),
    position,
  }));
}

/** Thrown inside an import's transaction to roll it back. */
class RollbackImport extends Error {}

/** Splits values into chunks small enough for a `whereIn` on any database. */
function chunks<T>(values: T[], size = 500): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < values.length; i += size) {
    result.push(values.slice(i, i + size));
  }
  return result;
}

/** Whether two versions of a term have the same content. */
function sameContent(a: TermInput, b: TermInput): boolean {
  const comparable = (input: TermInput) =>
    JSON.stringify({
      ...snapshotOf(input),
      relatedTermIds: [...input.relatedTermIds].sort(),
    });
  return comparable(a) === comparable(b);
}

/** Describes why an import row could not be written. */
function importErrorOf(
  row: GlossaryImportRow,
  error: unknown,
): TermImportError {
  if (error instanceof TermNameConflictError) {
    const alias = row.aliases.find(a => a.alias === error.alias);
    let field: TermImportError['field'] = 'name';
    if (alias) {
      field = alias.kind === 'acronym' ? 'acronyms' : 'synonyms';
    }
    return { row: row.row, field, message: error.message };
  }
  if (isDatabaseConflictError(error)) {
    return {
      row: row.row,
      message: 'Another term already uses this name, alias or slug',
    };
  }
  if (error instanceof ConflictError || error instanceof InputError) {
    return { row: row.row, message: error.message };
  }
  throw error;
}

/** A {@link GlossaryStore} backed by the plugin's Knex database. */
export class DatabaseGlossaryStore implements GlossaryStore {
  static async create(options: { knex: Knex }): Promise<DatabaseGlossaryStore> {
    return new DatabaseGlossaryStore(options.knex);
  }

  private constructor(private readonly knex: Knex) {}

  async createTerm(options: CreateTermOptions): Promise<GlossaryTerm> {
    const termId = randomUUID();
    await this.write(tx => this.createTermInTx(tx, termId, options));
    return (await this.getTerm(termId))!;
  }

  async getTerm(id: string): Promise<GlossaryTerm | undefined> {
    const row = await this.liveTerms(this.knex).where({ id }).first();
    return row ? (await this.hydrate([row]))[0] : undefined;
  }

  async getTermBySlug(slug: string): Promise<GlossaryTerm | undefined> {
    const row = await this.liveTerms(this.knex).where({ slug }).first();
    return row ? (await this.hydrate([row]))[0] : undefined;
  }

  async getTermsByIds(ids: string[]): Promise<Array<GlossaryTerm | undefined>> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.liveTerms(this.knex).whereIn('id', ids);
    const terms = new Map(
      (await this.hydrate(rows)).map(term => [term.id, term]),
    );
    return ids.map(id => terms.get(id));
  }

  async listTerms(options: ListTermsOptions = {}): Promise<TermList> {
    const query = this.liveTerms(this.knex);
    applyTermAccess(query, options.access ?? 'all', TERMS);

    if (options.ownerRef !== undefined) {
      query.where({ owner_ref: options.ownerRef });
    }

    if (options.letter !== undefined) {
      const letter = options.letter.toLowerCase();
      if (letter === '#') {
        query.whereNotIn(
          this.knex.raw('substr(normalized_name, 1, 1)') as any,
          LETTERS,
        );
      } else if (LETTERS.includes(letter)) {
        query.where('normalized_name', 'like', `${letter}%`);
      } else {
        throw new InputError(
          `Invalid letter '${options.letter}'; use a to z, or # for other names`,
        );
      }
    }

    const nameNeedle = normalizeTermName(options.q ?? '');
    const definitionNeedle = (options.q ?? '').trim().toLowerCase();
    if (definitionNeedle) {
      query.where(search => {
        if (nameNeedle) {
          search.whereExists(names =>
            names
              .select(this.knex.raw('1'))
              .from(ALIASES)
              .whereRaw(`${ALIASES}.term_id = ${TERMS}.id`)
              .andWhereRaw('normalized_alias like ? escape ?', [
                `%${escapeLike(nameNeedle)}%`,
                '\\',
              ]),
          );
        }
        search.orWhereRaw('lower(definition) like ? escape ?', [
          `%${escapeLike(definitionNeedle)}%`,
          '\\',
        ]);
      });
    }

    const [{ count }] = await query
      .clone()
      .clearSelect()
      .count<Array<{ count: number | string }>>({ count: '*' });
    const rows = await query
      .orderBy([
        { column: 'normalized_name', order: 'asc' },
        { column: 'id', order: 'asc' },
      ])
      .limit(clampLimit(options.limit))
      .offset(clampOffset(options.offset));

    return { items: await this.hydrate(rows), totalCount: Number(count) };
  }

  async updateTerm(
    id: string,
    options: UpdateTermOptions,
  ): Promise<GlossaryTerm> {
    await this.write(tx => this.updateTermInTx(tx, id, options));
    return (await this.getTerm(id))!;
  }

  async deleteTerm(id: string, options: DeleteTermOptions = {}): Promise<void> {
    await this.knex.transaction(tx => this.deleteTermInTx(tx, id, options));
  }

  async importTerms(options: ImportTermsOptions): Promise<TermImportResult> {
    const { rows, authorRef, dryRun = false } = options;
    const errors: TermImportError[] = [];
    let results: TermImportRow[] = [];
    let applied = false;

    try {
      await this.knex.transaction(async tx => {
        // Match rows to existing terms by name, and give new rows an ID.
        const names = rows.map(row => normalizeTermName(row.name));
        const existing = new Map<string, TermRow>();
        for (const chunk of chunks(names)) {
          for (const term of await this.liveTerms(tx).whereIn(
            'normalized_name',
            chunk,
          )) {
            existing.set(term.normalized_name, term);
          }
        }
        const ids = names.map(name => existing.get(name)?.id ?? randomUUID());
        const indexById = new Map(ids.map((id, index) => [id, index]));

        // Resolve related names: rows first, then other live terms.
        const idByName = new Map(
          names.map((name, index) => [name, ids[index]]),
        );
        const otherNames = [
          ...new Set(rows.flatMap(row => row.related.map(normalizeTermName))),
        ].filter(name => !idByName.has(name));
        for (const chunk of chunks(otherNames)) {
          for (const term of await this.liveTerms(tx)
            .whereIn('normalized_name', chunk)
            .select('id', 'normalized_name')) {
            idByName.set(term.normalized_name, term.id);
          }
        }

        // Relations are symmetric: add the reverse of every link in the file.
        const related = rows.map(() => new Set<string>());
        rows.forEach((row, index) => {
          for (const name of row.related) {
            const relatedId = idByName.get(normalizeTermName(name));
            if (!relatedId) {
              errors.push({
                row: row.row,
                field: 'related',
                message: `Related term "${name}" is not in the file or the glossary`,
              });
              continue;
            }
            related[index].add(relatedId);
            const other = indexById.get(relatedId);
            if (other !== undefined) {
              related[other].add(ids[index]);
            }
          }
        });
        // Updated terms keep their relations to terms outside the file.
        const updatedIds = ids.filter((_, index) => existing.has(names[index]));
        for (const chunk of chunks(updatedIds)) {
          for (const relation of await tx<RelationRow>(RELATIONS).whereIn(
            'term_id',
            chunk,
          )) {
            if (!indexById.has(relation.related_term_id)) {
              related[indexById.get(relation.term_id)!].add(
                relation.related_term_id,
              );
            }
          }
        }
        related.forEach((set, index) => {
          if (set.size > MAX_RELATED_TERMS) {
            errors.push({
              row: rows[index].row,
              field: 'related',
              message: `Would have ${set.size} related terms; at most ${MAX_RELATED_TERMS} are allowed`,
            });
          }
        });

        // Free the names of the terms being updated, so that rows can swap
        // aliases between them, then claim each row's names in turn.
        for (const chunk of chunks(updatedIds)) {
          await tx<AliasRow>(ALIASES).whereIn('term_id', chunk).delete();
        }
        const now = new Date();
        const slugs: string[] = [];
        for (const [index, row] of rows.entries()) {
          const term = existing.get(names[index]);
          const aliases = aliasRows(ids[index], { ...row, relatedTermIds: [] });
          try {
            await tx.transaction(async savepoint => {
              await this.assertNamesAvailable(savepoint, ids[index], aliases);
              if (!term) {
                slugs[index] = await this.uniqueSlug(savepoint, row.name);
                await savepoint<TermRow>(TERMS).insert({
                  id: ids[index],
                  slug: slugs[index],
                  name: row.name,
                  normalized_name: names[index],
                  definition: row.definition,
                  owner_ref: row.ownerRef,
                  current_revision_id: null,
                  created_by: authorRef,
                  created_at: now,
                  updated_at: now,
                  deleted_at: null,
                });
              } else {
                slugs[index] = term.slug;
              }
              await savepoint<AliasRow>(ALIASES).insert(aliases);
            });
          } catch (error) {
            errors.push(importErrorOf(row, error));
          }
        }
        if (errors.length > 0) {
          throw new RollbackImport();
        }

        for (const [index, id] of ids.entries()) {
          await this.replaceRelations(tx, id, [...related[index]]);
        }

        for (const [index, row] of rows.entries()) {
          const term = existing.get(names[index]);
          const input: TermInput = {
            name: row.name,
            definition: row.definition,
            aliases: row.aliases,
            relatedTermIds: [...related[index]],
            ownerRef: row.ownerRef,
          };
          const result: TermImportRow = {
            row: row.row,
            name: row.name,
            action: term ? 'update' : 'create',
            slug: slugs[index],
            termId: ids[index],
          };
          results.push(result);

          if (term) {
            const current = term.current_revision_id
              ? await tx<RevisionRow>(REVISIONS)
                  .where({ id: term.current_revision_id })
                  .first()
              : undefined;
            if (
              current &&
              sameContent(JSON.parse(current.snapshot) as TermInput, input)
            ) {
              result.action = 'unchanged';
              continue;
            }
          }
          const revision = await this.appendRevision(
            tx,
            ids[index],
            { input, authorRef },
            now,
          );
          if (term) {
            await tx<TermRow>(TERMS).where({ id: term.id }).update({
              name: input.name,
              normalized_name: names[index],
              definition: input.definition,
              owner_ref: input.ownerRef,
              updated_at: revision.created_at,
            });
          }
        }

        if (dryRun) {
          throw new RollbackImport();
        }
        applied = true;
      });
    } catch (error) {
      if (!(error instanceof RollbackImport)) {
        if (isDatabaseConflictError(error)) {
          throw new ConflictError(
            'Another term already uses one of these names, aliases or slugs',
          );
        }
        throw error;
      }
    }

    if (errors.length > 0) {
      results = [];
    } else if (!applied) {
      // A dry run's new IDs were never written.
      results = results.map(({ termId, ...result }) =>
        result.action === 'create' ? result : { ...result, termId },
      );
    }
    const count = (action: TermImportRow['action']) =>
      results.filter(result => result.action === action).length;
    return {
      applied,
      summary: {
        created: count('create'),
        updated: count('update'),
        unchanged: count('unchanged'),
      },
      rows: results,
      errors,
    };
  }

  async createChangeRequest(
    options: CreateChangeRequestOptions,
  ): Promise<ChangeRequest> {
    const id = randomUUID();
    const { action, termId, proposed, baseRevisionId } = options;

    if (action === 'create') {
      if (termId !== undefined || baseRevisionId !== undefined || !proposed) {
        throw new InputError(
          'A create request needs proposed content and no termId or baseRevisionId',
        );
      }
    } else if (action === 'update') {
      if (!termId || !baseRevisionId || !proposed) {
        throw new InputError(
          'An update request needs termId, baseRevisionId and proposed content',
        );
      }
    } else if (!termId || !baseRevisionId || proposed !== undefined) {
      throw new InputError(
        'A delete request needs termId and baseRevisionId and no proposed content',
      );
    }

    try {
      await this.knex.transaction(async tx => {
        if (termId) {
          const term = await this.requireLiveTerm(tx, termId);
          this.assertBaseRevision(term, baseRevisionId!);
          const open = await tx<ChangeRequestRow>(CHANGE_REQUESTS)
            .where({
              term_id: termId,
              author_ref: options.authorRef,
              status: 'open',
            })
            .first('id');
          if (open) {
            throw openRequestConflict(termId, open.id);
          }
        }
        if (proposed) {
          await this.assertNamesAvailable(
            tx,
            termId ?? id,
            aliasRows(termId ?? id, proposed),
          );
          await this.assertRelatedTerms(
            tx,
            termId ?? id,
            proposed.relatedTermIds,
          );
        }

        const now = new Date();
        await tx<ChangeRequestRow>(CHANGE_REQUESTS).insert({
          id,
          term_id: termId ?? null,
          action,
          proposed: proposed ? JSON.stringify(snapshotOf(proposed)) : null,
          base_revision_id: baseRevisionId ?? null,
          status: 'open',
          author_ref: options.authorRef,
          comment: options.comment || null,
          reviewer_ref: null,
          review_comment: null,
          created_at: now,
          updated_at: now,
          resolved_at: null,
        });
      });
    } catch (error) {
      if (isDatabaseConflictError(error)) {
        throw openRequestConflict(termId!);
      }
      throw error;
    }

    return (await this.getChangeRequest(id))!;
  }

  async getChangeRequest(id: string): Promise<ChangeRequest | undefined> {
    const row = await this.knex<ChangeRequestRow>(CHANGE_REQUESTS)
      .where({ id })
      .first();
    return row ? toChangeRequest(row) : undefined;
  }

  async listChangeRequests(
    options: ListChangeRequestsOptions = {},
  ): Promise<ChangeRequestList> {
    const query = this.knex<ChangeRequestRow>(CHANGE_REQUESTS);
    if (options.status !== undefined) {
      query.where(`${CHANGE_REQUESTS}.status`, options.status);
    }
    if (options.termId !== undefined) {
      query.where(`${CHANGE_REQUESTS}.term_id`, options.termId);
    }
    if (options.authorRef !== undefined) {
      query.where(`${CHANGE_REQUESTS}.author_ref`, options.authorRef);
    }
    const readAccess = options.readAccess ?? 'all';
    if (readAccess !== 'all') {
      query.where(readable =>
        readable
          .whereNull(`${CHANGE_REQUESTS}.term_id`)
          .orWhereIn(
            `${CHANGE_REQUESTS}.term_id`,
            applyTermAccess(
              this.knex(TERMS).select(`${TERMS}.id`),
              readAccess,
              TERMS,
            ),
          ),
      );
    }
    const reviewer = options.reviewableBy;
    if (reviewer) {
      query
        .where(`${CHANGE_REQUESTS}.status`, 'open')
        .whereNot(`${CHANGE_REQUESTS}.author_ref`, reviewer.userEntityRef)
        .where(reviewable => {
          if (reviewer.termAccess !== 'none') {
            reviewable.orWhereIn(
              `${CHANGE_REQUESTS}.term_id`,
              applyTermAccess(
                this.liveTerms(this.knex).select(`${TERMS}.id`),
                reviewer.termAccess,
                TERMS,
              ),
            );
          }
          if (reviewer.newTerms) {
            reviewable.orWhere(newTerm =>
              newTerm
                .whereNull(`${CHANGE_REQUESTS}.term_id`)
                .where(`${CHANGE_REQUESTS}.action`, 'create'),
            );
          }
          if (reviewer.termAccess === 'none' && !reviewer.newTerms) {
            reviewable.whereRaw('1 = 0');
          }
        });
    }

    const [{ count }] = await query
      .clone()
      .count<Array<{ count: number | string }>>({ count: '*' });
    const rows = await query
      .select(`${CHANGE_REQUESTS}.*`)
      .orderBy([
        { column: `${CHANGE_REQUESTS}.created_at`, order: 'desc' },
        { column: `${CHANGE_REQUESTS}.id`, order: 'desc' },
      ])
      .limit(clampLimit(options.limit))
      .offset(clampOffset(options.offset));
    return { items: rows.map(toChangeRequest), totalCount: Number(count) };
  }

  async approveChangeRequest(
    id: string,
    options: ReviewChangeRequestOptions,
  ): Promise<ChangeRequest> {
    await this.write(async tx => {
      const request = await this.requireOpenChangeRequest(tx, id);
      const change: TermChangeAuthor = {
        authorRef: request.author_ref,
        approvedBy: options.reviewerRef,
        changeRequestId: id,
      };
      const proposed = request.proposed
        ? (JSON.parse(request.proposed) as TermInput)
        : undefined;

      let termId = request.term_id;
      if (request.action === 'create') {
        termId = randomUUID();
        await this.createTermInTx(tx, termId, {
          ...change,
          input: proposed!,
        });
      } else {
        const term = await this.liveTerms(tx)
          .where({ id: request.term_id! })
          .first();
        if (!term) {
          throw new ConflictError(
            `Term ${request.term_id} has been deleted since the request was made`,
          );
        }
        if (request.action === 'update') {
          await this.updateTermInTx(tx, term.id, {
            ...change,
            input: proposed!,
            baseRevisionId: request.base_revision_id ?? '',
          });
        } else {
          await this.deleteTermInTx(tx, term.id, {
            baseRevisionId: request.base_revision_id ?? '',
          });
        }
      }

      await this.resolveChangeRequest(tx, id, 'approved', {
        term_id: termId,
        reviewer_ref: options.reviewerRef,
        review_comment: options.comment || null,
      });
    });
    return (await this.getChangeRequest(id))!;
  }

  async rejectChangeRequest(
    id: string,
    options: ReviewChangeRequestOptions,
  ): Promise<ChangeRequest> {
    await this.knex.transaction(async tx => {
      await this.requireOpenChangeRequest(tx, id);
      await this.resolveChangeRequest(tx, id, 'rejected', {
        reviewer_ref: options.reviewerRef,
        review_comment: options.comment || null,
      });
    });
    return (await this.getChangeRequest(id))!;
  }

  async withdrawChangeRequest(
    id: string,
    options: { authorRef: string },
  ): Promise<ChangeRequest> {
    await this.knex.transaction(async tx => {
      const request = await this.requireOpenChangeRequest(tx, id);
      if (request.author_ref !== options.authorRef) {
        throw new NotAllowedError(
          'Only the author can withdraw a change request',
        );
      }
      await this.resolveChangeRequest(tx, id, 'withdrawn', {});
    });
    return (await this.getChangeRequest(id))!;
  }

  async listRevisions(
    termId: string,
    options: ListRevisionsOptions = {},
  ): Promise<TermRevisionList> {
    await this.requireLiveTerm(this.knex, termId);
    const query = this.knex<RevisionRow>(REVISIONS).where({ term_id: termId });
    const [{ count }] = await query
      .clone()
      .count<Array<{ count: number | string }>>({ count: '*' });
    const rows = await query
      .orderBy([
        { column: 'created_at', order: 'desc' },
        { column: 'id', order: 'desc' },
      ])
      .limit(clampLimit(options.limit))
      .offset(clampOffset(options.offset));
    return { items: rows.map(toRevision), totalCount: Number(count) };
  }

  async getRevision(
    termId: string,
    revisionId: string,
  ): Promise<TermRevision | undefined> {
    const term = await this.liveTerms(this.knex)
      .where({ id: termId })
      .first('id');
    if (!term) {
      return undefined;
    }
    const row = await this.knex<RevisionRow>(REVISIONS)
      .where({ id: revisionId, term_id: termId })
      .first();
    return row ? toRevision(row) : undefined;
  }

  private async createTermInTx(
    tx: Knex.Transaction,
    termId: string,
    options: CreateTermOptions,
  ): Promise<void> {
    const { input } = options;
    const aliases = aliasRows(termId, input);
    await this.assertNamesAvailable(tx, termId, aliases);
    await this.assertRelatedTerms(tx, termId, input.relatedTermIds);
    if (options.slug !== undefined && RESERVED_SLUGS.includes(options.slug)) {
      throw new InputError(
        `'${options.slug}' is reserved and cannot be a slug`,
      );
    }
    const slug = options.slug ?? (await this.uniqueSlug(tx, input.name));

    const now = new Date();
    await tx<TermRow>(TERMS).insert({
      id: termId,
      slug,
      name: input.name,
      normalized_name: normalizeTermName(input.name),
      definition: input.definition,
      owner_ref: input.ownerRef,
      current_revision_id: null,
      created_by: options.authorRef,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
    await tx<AliasRow>(ALIASES).insert(aliases);
    await this.replaceRelations(tx, termId, input.relatedTermIds);
    await this.appendRevision(tx, termId, options, now);
  }

  private async updateTermInTx(
    tx: Knex.Transaction,
    id: string,
    options: UpdateTermOptions,
  ): Promise<void> {
    const { input } = options;
    const row = await this.requireLiveTerm(tx, id);
    this.assertBaseRevision(row, options.baseRevisionId);

    const aliases = aliasRows(id, input);
    await this.assertNamesAvailable(tx, id, aliases);
    await this.assertRelatedTerms(tx, id, input.relatedTermIds);

    await tx<AliasRow>(ALIASES).where({ term_id: id }).delete();
    await tx<AliasRow>(ALIASES).insert(aliases);
    await this.replaceRelations(tx, id, input.relatedTermIds);
    const revision = await this.appendRevision(tx, id, options);

    await tx<TermRow>(TERMS)
      .where({ id })
      .update({
        name: input.name,
        normalized_name: normalizeTermName(input.name),
        definition: input.definition,
        owner_ref: input.ownerRef,
        current_revision_id: revision.id,
        updated_at: revision.created_at,
      });
  }

  private async deleteTermInTx(
    tx: Knex.Transaction,
    id: string,
    options: DeleteTermOptions,
  ): Promise<void> {
    const row = await this.requireLiveTerm(tx, id);
    if (options.baseRevisionId !== undefined) {
      this.assertBaseRevision(row, options.baseRevisionId);
    }
    await tx<AliasRow>(ALIASES).where({ term_id: id }).delete();
    await this.replaceRelations(tx, id, []);
    const now = new Date();
    await tx<TermRow>(TERMS)
      .where({ id })
      .update({ deleted_at: now, updated_at: now });
  }

  private async requireOpenChangeRequest(
    tx: Knex.Transaction,
    id: string,
  ): Promise<ChangeRequestRow> {
    const row = await tx<ChangeRequestRow>(CHANGE_REQUESTS)
      .where({ id })
      .first();
    if (!row) {
      throw new NotFoundError(`Change request ${id} not found`);
    }
    if (row.status !== 'open') {
      throw new ConflictError(
        `Change request ${id} is ${row.status}, not open`,
      );
    }
    return row;
  }

  /**
   * Moves an open change request to a final status. The update only matches
   * an open request, so of two concurrent reviews only one succeeds.
   */
  private async resolveChangeRequest(
    tx: Knex.Transaction,
    id: string,
    status: Exclude<ChangeRequestStatus, 'open'>,
    fields: Partial<ChangeRequestRow>,
  ): Promise<void> {
    const now = new Date();
    const updated = await tx<ChangeRequestRow>(CHANGE_REQUESTS)
      .where({ id, status: 'open' })
      .update({ ...fields, status, updated_at: now, resolved_at: now });
    if (updated !== 1) {
      throw new ConflictError(`Change request ${id} is no longer open`);
    }
  }

  /**
   * Runs a write in a transaction. A unique-index violation that slipped past
   * the checks, for example from a concurrent write, becomes a ConflictError.
   */
  private async write(fn: (tx: Knex.Transaction) => Promise<void>) {
    try {
      await this.knex.transaction(fn);
    } catch (error) {
      if (isDatabaseConflictError(error)) {
        throw new ConflictError(
          'Another term already uses this name, alias or slug',
        );
      }
      throw error;
    }
  }

  private liveTerms(db: Knex | Knex.Transaction) {
    return db<TermRow>(TERMS).whereNull('deleted_at');
  }

  private async requireLiveTerm(
    db: Knex | Knex.Transaction,
    id: string,
  ): Promise<TermRow> {
    const row = await this.liveTerms(db).where({ id }).first();
    if (!row) {
      throw new NotFoundError(`Term ${id} not found`);
    }
    return row;
  }

  private assertBaseRevision(row: TermRow, baseRevisionId: string) {
    if (row.current_revision_id !== baseRevisionId) {
      throw new ConflictError(
        `Term ${row.id} has changed since revision ${baseRevisionId}; its current revision is ${row.current_revision_id}`,
      );
    }
  }

  /** Throws if another live term already uses one of the names. */
  private async assertNamesAvailable(
    tx: Knex.Transaction,
    termId: string,
    aliases: AliasRow[],
  ) {
    const taken = await tx<AliasRow>(ALIASES)
      .join(TERMS, `${TERMS}.id`, `${ALIASES}.term_id`)
      .whereIn(
        'normalized_alias',
        aliases.map(alias => alias.normalized_alias),
      )
      .whereNot('term_id', termId)
      .select<Array<RelatedTermRef & { normalized_alias: string }>>(
        'normalized_alias',
        `${TERMS}.id as id`,
        `${TERMS}.slug as slug`,
        `${TERMS}.name as name`,
      )
      .first();
    if (taken) {
      const alias = aliases.find(
        a => a.normalized_alias === taken.normalized_alias,
      )!;
      throw new TermNameConflictError(alias.alias, {
        id: taken.id,
        slug: taken.slug,
        name: taken.name,
      });
    }
  }

  /** Throws unless every related term is a live term other than this one. */
  private async assertRelatedTerms(
    tx: Knex.Transaction,
    termId: string,
    relatedTermIds: string[],
  ) {
    if (relatedTermIds.includes(termId)) {
      throw new InputError('A term cannot be related to itself');
    }
    if (relatedTermIds.length === 0) {
      return;
    }
    const found = await this.liveTerms(tx)
      .whereIn('id', relatedTermIds)
      .pluck('id');
    const missing = relatedTermIds.filter(id => !found.includes(id));
    if (missing.length > 0) {
      throw new InputError(`Related terms not found: ${missing.join(', ')}`);
    }
  }

  /** Replaces a term's relations, keeping both directions in step. */
  private async replaceRelations(
    tx: Knex.Transaction,
    termId: string,
    relatedTermIds: string[],
  ) {
    await tx<RelationRow>(RELATIONS)
      .where({ term_id: termId })
      .orWhere({ related_term_id: termId })
      .delete();
    if (relatedTermIds.length > 0) {
      await tx<RelationRow>(RELATIONS).insert(
        relatedTermIds.flatMap(relatedId => [
          { term_id: termId, related_term_id: relatedId },
          { term_id: relatedId, related_term_id: termId },
        ]),
      );
    }
  }

  private async appendRevision(
    tx: Knex.Transaction,
    termId: string,
    options: CreateTermOptions | UpdateTermOptions,
    now: Date = new Date(),
  ): Promise<RevisionRow> {
    // Keep revision timestamps strictly increasing per term, so that ordering
    // by created_at is stable even within one millisecond.
    let createdAt = now;
    const latest = await tx<RevisionRow>(REVISIONS)
      .where({ term_id: termId })
      .max({ created_at: 'created_at' })
      .first();
    if (latest?.created_at) {
      const previous = toDate(latest.created_at).getTime();
      if (createdAt.getTime() <= previous) {
        createdAt = new Date(previous + 1);
      }
    }

    const row: RevisionRow = {
      id: randomUUID(),
      term_id: termId,
      snapshot: JSON.stringify(snapshotOf(options.input)),
      author_ref: options.authorRef,
      approved_by: options.approvedBy ?? null,
      change_request_id: options.changeRequestId ?? null,
      created_at: createdAt,
    };
    await tx<RevisionRow>(REVISIONS).insert(row);
    await tx<TermRow>(TERMS)
      .where({ id: termId })
      .update({ current_revision_id: row.id });
    return row;
  }

  /** The slug for a name, with a numeric suffix if a live term has it. */
  private async uniqueSlug(tx: Knex.Transaction, name: string) {
    const base = slugify(name);
    const taken = new Set([
      ...RESERVED_SLUGS,
      ...(await this.liveTerms(tx)
        .where(builder =>
          builder.where({ slug: base }).orWhere('slug', 'like', `${base}-%`),
        )
        .pluck('slug')),
    ]);
    if (!taken.has(base)) {
      return base;
    }
    let suffix = 2;
    while (taken.has(`${base}-${suffix}`)) {
      suffix += 1;
    }
    return `${base}-${suffix}`;
  }

  /** Adds aliases and related terms to term rows. */
  private async hydrate(rows: TermRow[]): Promise<GlossaryTerm[]> {
    if (rows.length === 0) {
      return [];
    }
    const ids = rows.map(row => row.id);

    const aliases = await this.knex<AliasRow>(ALIASES)
      .whereIn('term_id', ids)
      .whereNot('kind', 'name')
      .orderBy([
        { column: 'term_id', order: 'asc' },
        { column: 'position', order: 'asc' },
      ]);
    const related = await this.knex<RelationRow>(RELATIONS)
      .join(TERMS, `${TERMS}.id`, `${RELATIONS}.related_term_id`)
      .whereIn(`${RELATIONS}.term_id`, ids)
      .whereNull(`${TERMS}.deleted_at`)
      .orderBy([
        { column: `${TERMS}.normalized_name`, order: 'asc' },
        { column: `${TERMS}.id`, order: 'asc' },
      ])
      .select<Array<RelatedTermRef & { term_id: string }>>(
        `${RELATIONS}.term_id as term_id`,
        `${TERMS}.id as id`,
        `${TERMS}.slug as slug`,
        `${TERMS}.name as name`,
      );

    return rows.map(row => {
      if (!row.current_revision_id) {
        throw new Error(`Term ${row.id} has no revision`);
      }
      return {
        id: row.id,
        slug: row.slug,
        name: row.name,
        definition: row.definition,
        aliases: aliases
          .filter(alias => alias.term_id === row.id)
          .map(alias => ({
            alias: alias.alias,
            kind: alias.kind as TermAlias['kind'],
          })),
        relatedTerms: related
          .filter(ref => ref.term_id === row.id)
          .map(({ id, slug, name }) => ({ id, slug, name })),
        ownerRef: row.owner_ref,
        currentRevisionId: row.current_revision_id,
        createdBy: row.created_by,
        createdAt: toIso(row.created_at),
        updatedAt: toIso(row.updated_at),
      };
    });
  }
}
