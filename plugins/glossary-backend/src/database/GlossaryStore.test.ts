import { isDatabaseConflictError } from '@backstage/backend-plugin-api';
import { TestDatabaseId, TestDatabases } from '@backstage/backend-test-utils';
import {
  ConflictError,
  InputError,
  NotAllowedError,
  NotFoundError,
} from '@backstage/errors';
import {
  TermInput,
  parseGlossaryCsv,
} from '@beverts312/backstage-plugin-glossary-common';
import { Knex } from 'knex';
import {
  CreateChangeRequestOptions,
  DatabaseGlossaryStore,
  TermNameConflictError,
} from './GlossaryStore';
import { GlossaryTermAccess, isTermOwner } from '../permissions';
import { applyDatabaseMigrations } from './migrations';

jest.setTimeout(60_000);

const ALICE = 'user:default/alice';
const BOB = 'user:default/bob';
const SRE = 'group:default/sre';

/**
 * Asserts that a raw database write fails on a unique constraint.
 *
 * better-sqlite3 registers its error class with the native addon only once
 * per process, so in a Jest worker that already ran another SQLite test file
 * its errors come from that file's realm and fail `instanceof Error` here,
 * which makes `rejects.toThrow()` report that nothing was thrown. Check the
 * error's shape instead.
 */
async function expectUniqueViolation(write: PromiseLike<unknown>) {
  const error = await Promise.resolve(write).then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeDefined();
  expect(isDatabaseConflictError(error)).toBe(true);
}

function termInput(overrides: Partial<TermInput> = {}): TermInput {
  return {
    name: 'Service Level Objective',
    definition: 'A target value for a **service level indicator**.',
    aliases: [{ alias: 'SLO', kind: 'acronym' }],
    relatedTermIds: [],
    ownerRef: SRE,
    ...overrides,
  };
}

describe('DatabaseGlossaryStore', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  describe.each(databases.eachSupportedId())('%p', databaseId => {
    let knex: Knex;
    let store: DatabaseGlossaryStore;

    beforeEach(async () => {
      knex = await databases.init(databaseId as TestDatabaseId);
      await applyDatabaseMigrations(knex);
      store = await DatabaseGlossaryStore.create({ knex });
    });

    afterEach(async () => {
      await knex.destroy();
    });

    function create(overrides: Partial<TermInput> = {}, slug?: string) {
      return store.createTerm({
        input: termInput(overrides),
        authorRef: ALICE,
        slug,
      });
    }

    describe('createTerm', () => {
      it('creates a term with a first revision', async () => {
        const term = await create();

        expect(term).toEqual({
          id: expect.any(String),
          slug: 'service-level-objective',
          name: 'Service Level Objective',
          definition: 'A target value for a **service level indicator**.',
          aliases: [{ alias: 'SLO', kind: 'acronym' }],
          relatedTerms: [],
          ownerRef: SRE,
          currentRevisionId: expect.any(String),
          createdBy: ALICE,
          createdAt: expect.any(String),
          updatedAt: term.createdAt,
        });
        await expect(store.getTerm(term.id)).resolves.toEqual(term);
        await expect(
          store.getTermBySlug('service-level-objective'),
        ).resolves.toEqual(term);

        await expect(
          store.getRevision(term.id, term.currentRevisionId),
        ).resolves.toEqual({
          id: term.currentRevisionId,
          termId: term.id,
          snapshot: termInput(),
          authorRef: ALICE,
          approvedBy: null,
          changeRequestId: null,
          createdAt: term.createdAt,
        });
      });

      it('records the approver and change request', async () => {
        const changeRequestId = '0d3c1a62-4f51-4d8e-9f0c-1b2a3c4d5e6f';
        const term = await store.createTerm({
          input: termInput(),
          authorRef: BOB,
          approvedBy: ALICE,
          changeRequestId,
        });
        await expect(
          store.getRevision(term.id, term.currentRevisionId),
        ).resolves.toMatchObject({
          authorRef: BOB,
          approvedBy: ALICE,
          changeRequestId,
        });
      });

      it('keeps aliases in order', async () => {
        const aliases = [
          { alias: 'SLO', kind: 'acronym' as const },
          { alias: 'Service objective', kind: 'synonym' as const },
          { alias: 'Reliability target', kind: 'synonym' as const },
        ];
        const term = await create({ aliases });
        expect(term.aliases).toEqual(aliases);
      });

      it('makes slugs unique with a suffix', async () => {
        await create({ name: 'C', aliases: [] });
        const cpp = await create({ name: 'C++', aliases: [] });
        const cSharp = await create({ name: 'C#', aliases: [] });
        expect([cpp.slug, cSharp.slug]).toEqual(['c-2', 'c-3']);
      });

      it('never uses a reserved slug', async () => {
        await expect(
          create({ name: 'New', aliases: [] }),
        ).resolves.toMatchObject({ slug: 'new-2' });
        await expect(
          create({ name: 'Change requests', aliases: [] }),
        ).resolves.toMatchObject({ slug: 'change-requests-2' });
        await expect(
          create({ name: 'Reviews', aliases: [] }),
        ).resolves.toMatchObject({ slug: 'reviews-2' });
        await expect(
          create({ name: 'Other', aliases: [] }, 'new'),
        ).rejects.toThrow(InputError);
      });

      it('uses an explicit slug', async () => {
        const term = await create({}, 'slo');
        expect(term.slug).toBe('slo');
        await expect(
          create({ name: 'Other', aliases: [] }, 'slo'),
        ).rejects.toThrow(ConflictError);
      });

      it.each([
        [
          'name matches an existing name',
          { name: 'service-level objective', aliases: [] },
        ],
        ['name matches an existing alias', { name: 's.l.o.', aliases: [] }],
        [
          'alias matches an existing name',
          {
            name: 'Objective',
            aliases: [
              { alias: 'Service Level Objective', kind: 'synonym' as const },
            ],
          },
        ],
        [
          'alias matches an existing alias',
          {
            name: 'Objective',
            aliases: [{ alias: 'slo', kind: 'acronym' as const }],
          },
        ],
      ])('rejects a collision when the %s', async (_, overrides) => {
        await create();
        const error = await create(overrides).catch(e => e);
        expect(error).toBeInstanceOf(ConflictError);
        expect(error.message).toContain(
          "of the term 'Service Level Objective'",
        );
        await expect(store.listTerms()).resolves.toMatchObject({
          totalCount: 1,
        });
      });

      it('links related terms in both directions', async () => {
        const sli = await create({
          name: 'Service Level Indicator',
          aliases: [],
        });
        const slo = await create({ relatedTermIds: [sli.id] });

        expect(slo.relatedTerms).toEqual([
          { id: sli.id, slug: sli.slug, name: sli.name },
        ]);
        await expect(store.getTerm(sli.id)).resolves.toMatchObject({
          relatedTerms: [{ id: slo.id, slug: slo.slug, name: slo.name }],
        });
      });

      it('rejects missing related terms', async () => {
        await expect(
          create({ relatedTermIds: ['0d3c1a62-4f51-4d8e-9f0c-1b2a3c4d5e6f'] }),
        ).rejects.toThrow(InputError);
      });
    });

    describe('listTerms', () => {
      beforeEach(async () => {
        await create();
        await create({
          name: 'Error budget',
          definition: 'How much unreliability an SLO allows.',
          aliases: [],
          ownerRef: ALICE,
        });
        await create({
          name: '99th percentile',
          definition: 'A latency measure.',
          aliases: [{ alias: 'p99', kind: 'acronym' }],
        });
        await create({
          name: 'Toil',
          definition: 'Manual, repetitive work_items; 100% avoidable.',
          aliases: [],
        });
      });

      async function names(options = {}) {
        const { items } = await store.listTerms(options);
        return items.map(term => term.name);
      }

      it('lists terms sorted by name with a total', async () => {
        await expect(store.listTerms({ limit: 2 })).resolves.toMatchObject({
          totalCount: 4,
          items: [{ name: '99th percentile' }, { name: 'Error budget' }],
        });
        await expect(names({ limit: 2, offset: 2 })).resolves.toEqual([
          'Service Level Objective',
          'Toil',
        ]);
      });

      it('searches names and aliases after normalisation', async () => {
        await expect(names({ q: 'LEVEL-OBJ' })).resolves.toEqual([
          'Service Level Objective',
        ]);
        await expect(names({ q: 'P99' })).resolves.toEqual(['99th percentile']);
      });

      it('searches definitions', async () => {
        await expect(names({ q: 'slo' })).resolves.toEqual([
          'Error budget',
          'Service Level Objective',
        ]);
        await expect(names({ q: 'LATENCY' })).resolves.toEqual([
          '99th percentile',
        ]);
      });

      it('treats LIKE wildcards literally', async () => {
        await expect(names({ q: '100%' })).resolves.toEqual(['Toil']);
        await expect(names({ q: 'work_items' })).resolves.toEqual(['Toil']);
        await expect(names({ q: '%' })).resolves.toEqual(['Toil']);
        await expect(names({ q: 'wor_' })).resolves.toEqual([]);
      });

      it('counts only matching terms', async () => {
        await expect(
          store.listTerms({ q: 'slo', limit: 1 }),
        ).resolves.toMatchObject({
          totalCount: 2,
          items: [{ name: 'Error budget' }],
        });
      });

      it('filters by first letter', async () => {
        await expect(names({ letter: 's' })).resolves.toEqual([
          'Service Level Objective',
        ]);
        await expect(names({ letter: 'E' })).resolves.toEqual(['Error budget']);
        await expect(names({ letter: '#' })).resolves.toEqual([
          '99th percentile',
        ]);
        await expect(names({ letter: 'x' })).resolves.toEqual([]);
        await expect(store.listTerms({ letter: 'ab' })).rejects.toThrow(
          InputError,
        );
      });

      it('filters by owner', async () => {
        await expect(names({ ownerRef: ALICE })).resolves.toEqual([
          'Error budget',
        ]);
      });

      it('limits terms to the access given, counting only those', async () => {
        const owners = (...values: string[]) => ({
          property: 'owner_ref' as const,
          values,
        });
        await expect(names({ access: 'all' })).resolves.toHaveLength(4);
        await expect(store.listTerms({ access: 'none' })).resolves.toEqual({
          items: [],
          totalCount: 0,
        });
        await expect(
          store.listTerms({ access: owners('User:Default/Alice'), limit: 0 }),
        ).resolves.toMatchObject({ totalCount: 1 });
        await expect(names({ access: owners() })).resolves.toEqual([]);
        await expect(
          names({ access: { not: owners(ALICE) }, q: 'slo' }),
        ).resolves.toEqual(['Service Level Objective']);
        await expect(
          names({ access: { anyOf: [owners(ALICE), owners(SRE)] } }),
        ).resolves.toHaveLength(4);
        await expect(
          names({ access: { allOf: [owners(ALICE, SRE), owners(SRE)] } }),
        ).resolves.toEqual([
          '99th percentile',
          'Service Level Objective',
          'Toil',
        ]);
      });

      it('filters in SQL as the IS_TERM_OWNER rule decides in code', async () => {
        const { items: all } = await store.listTerms();
        for (const claims of [[], [ALICE], [SRE.toUpperCase()], [ALICE, SRE]]) {
          const expected = all
            .filter(term => isTermOwner.apply(term, { claims }))
            .map(term => term.name);
          await expect(
            names({ access: isTermOwner.toQuery({ claims }) }),
          ).resolves.toEqual(expected);
        }
      });

      it('gets terms by id in the order given', async () => {
        const { items } = await store.listTerms({ limit: 2 });
        await expect(
          store.getTermsByIds([
            items[1].id,
            '0d3c1a62-4f51-4d8e-9f0c-1b2a3c4d5e6f',
            items[0].id,
          ]),
        ).resolves.toEqual([items[1], undefined, items[0]]);
        await expect(store.getTermsByIds([])).resolves.toEqual([]);
      });
    });

    describe('updateTerm', () => {
      it('replaces the content and writes a revision', async () => {
        const sli = await create({
          name: 'Service Level Indicator',
          aliases: [],
        });
        const term = await create();
        const input = termInput({
          name: 'Service-level objective',
          definition: 'Updated.',
          aliases: [{ alias: 'Reliability target', kind: 'synonym' }],
          relatedTermIds: [sli.id],
          ownerRef: ALICE,
        });

        const updated = await store.updateTerm(term.id, {
          input,
          baseRevisionId: term.currentRevisionId,
          authorRef: BOB,
        });

        expect(updated).toMatchObject({
          id: term.id,
          slug: term.slug,
          name: 'Service-level objective',
          definition: 'Updated.',
          aliases: input.aliases,
          relatedTerms: [{ id: sli.id }],
          ownerRef: ALICE,
          createdBy: ALICE,
        });
        expect(updated.currentRevisionId).not.toBe(term.currentRevisionId);

        const revisions = await store.listRevisions(term.id);
        expect(revisions.totalCount).toBe(2);
        expect(revisions.items.map(r => r.id)).toEqual([
          updated.currentRevisionId,
          term.currentRevisionId,
        ]);
        expect(revisions.items[0]).toMatchObject({
          authorRef: BOB,
          snapshot: input,
        });
        expect(revisions.items[1].snapshot).toEqual(termInput());
        await expect(
          store.listRevisions(term.id, { limit: 1, offset: 1 }),
        ).resolves.toMatchObject({
          totalCount: 2,
          items: [{ id: term.currentRevisionId }],
        });

        // The old alias is free again.
        await expect(
          create({ name: 'SLO', aliases: [] }),
        ).resolves.toBeDefined();
      });

      it('lets a term keep its own names', async () => {
        const term = await create();
        await expect(
          store.updateTerm(term.id, {
            input: termInput({ name: 'SERVICE LEVEL OBJECTIVE' }),
            baseRevisionId: term.currentRevisionId,
            authorRef: ALICE,
          }),
        ).resolves.toMatchObject({ name: 'SERVICE LEVEL OBJECTIVE' });
      });

      it("rejects another term's name or alias", async () => {
        await create();
        const other = await create({ name: 'Error budget', aliases: [] });
        await expect(
          store.updateTerm(other.id, {
            input: termInput({
              name: 'Error budget',
              aliases: [{ alias: 'SLO', kind: 'synonym' }],
            }),
            baseRevisionId: other.currentRevisionId,
            authorRef: ALICE,
          }),
        ).rejects.toThrow(ConflictError);
        await expect(store.getTerm(other.id)).resolves.toMatchObject({
          aliases: [],
        });
      });

      it('rejects a stale base revision', async () => {
        const term = await create();
        await store.updateTerm(term.id, {
          input: termInput({ definition: 'First edit.' }),
          baseRevisionId: term.currentRevisionId,
          authorRef: ALICE,
        });
        await expect(
          store.updateTerm(term.id, {
            input: termInput({ definition: 'Second edit.' }),
            baseRevisionId: term.currentRevisionId,
            authorRef: BOB,
          }),
        ).rejects.toThrow(ConflictError);
      });

      it('rejects relating a term to itself', async () => {
        const term = await create();
        await expect(
          store.updateTerm(term.id, {
            input: termInput({ relatedTermIds: [term.id] }),
            baseRevisionId: term.currentRevisionId,
            authorRef: ALICE,
          }),
        ).rejects.toThrow(InputError);
      });

      it('removes relations in both directions', async () => {
        const sli = await create({
          name: 'Service Level Indicator',
          aliases: [],
        });
        const slo = await create({ relatedTermIds: [sli.id] });
        await store.updateTerm(slo.id, {
          input: termInput({ relatedTermIds: [] }),
          baseRevisionId: slo.currentRevisionId,
          authorRef: ALICE,
        });
        await expect(store.getTerm(sli.id)).resolves.toMatchObject({
          relatedTerms: [],
        });
      });

      it('rejects a missing term', async () => {
        await expect(
          store.updateTerm('0d3c1a62-4f51-4d8e-9f0c-1b2a3c4d5e6f', {
            input: termInput(),
            baseRevisionId: '0d3c1a62-4f51-4d8e-9f0c-1b2a3c4d5e6f',
            authorRef: ALICE,
          }),
        ).rejects.toThrow(NotFoundError);
      });
    });

    describe('importTerms', () => {
      const HEADER = 'name,definition,owner,acronyms,synonyms,related';

      function importCsv(lines: string[], dryRun = false) {
        const { rows, errors } = parseGlossaryCsv(
          [HEADER, ...lines].join('\n'),
        );
        expect(errors).toEqual([]);
        return store.importTerms({ rows, authorRef: BOB, dryRun });
      }

      async function relatedNames(slug: string) {
        const term = await store.getTermBySlug(slug);
        return term!.relatedTerms.map(t => t.name);
      }

      it('creates terms related to each other and to existing terms', async () => {
        const existing = await create({ name: 'Error Budget', aliases: [] });

        const result = await importCsv([
          'Service Level Objective,A target.,group:sre,SLO,,Service Level Indicator; error budget',
          'Service Level Indicator,A measure.,user:ada,SLI,,',
        ]);

        expect(result).toEqual({
          applied: true,
          summary: { created: 2, updated: 0, unchanged: 0 },
          rows: [
            {
              row: 2,
              name: 'Service Level Objective',
              action: 'create',
              slug: 'service-level-objective',
              termId: expect.any(String),
            },
            {
              row: 3,
              name: 'Service Level Indicator',
              action: 'create',
              slug: 'service-level-indicator',
              termId: expect.any(String),
            },
          ],
          errors: [],
        });
        const slo = await store.getTermBySlug('service-level-objective');
        expect(slo).toMatchObject({
          aliases: [{ alias: 'SLO', kind: 'acronym' }],
          ownerRef: SRE,
          createdBy: BOB,
        });
        expect(await relatedNames('service-level-objective')).toEqual([
          'Error Budget',
          'Service Level Indicator',
        ]);
        expect(await relatedNames('service-level-indicator')).toEqual([
          'Service Level Objective',
        ]);
        expect(await relatedNames(existing.slug)).toEqual([
          'Service Level Objective',
        ]);
        await expect(store.listRevisions(slo!.id)).resolves.toMatchObject({
          totalCount: 1,
          items: [{ authorRef: BOB }],
        });
      });

      it('updates terms matched by name and skips unchanged ones', async () => {
        const slo = await create();
        const other = await create({ name: 'Toil', aliases: [] });
        const outside = await create({
          name: 'Error Budget',
          aliases: [],
          relatedTermIds: [slo.id],
        });
        const lines = [
          'service level objective,A new definition.,user:ada,SLO,,',
          'Toil,A target value for a **service level indicator**.,group:sre,,,',
        ];

        const first = await importCsv(lines);
        expect(first.summary).toEqual({ created: 0, updated: 1, unchanged: 1 });
        expect(first.rows.map(r => [r.action, r.termId, r.slug])).toEqual([
          ['update', slo.id, slo.slug],
          ['unchanged', other.id, other.slug],
        ]);
        const updated = await store.getTerm(slo.id);
        expect(updated).toMatchObject({
          name: 'service level objective',
          definition: 'A new definition.',
          ownerRef: 'user:default/ada',
        });
        // Relations to terms outside the file are kept.
        expect(updated!.relatedTerms.map(t => t.id)).toEqual([outside.id]);
        await expect(store.listRevisions(slo.id)).resolves.toMatchObject({
          totalCount: 2,
        });
        await expect(store.listRevisions(other.id)).resolves.toMatchObject({
          totalCount: 1,
        });

        const again = await importCsv(lines);
        expect(again.summary).toEqual({ created: 0, updated: 0, unchanged: 2 });
        await expect(store.listRevisions(slo.id)).resolves.toMatchObject({
          totalCount: 2,
        });
      });

      it('lets updated terms swap aliases', async () => {
        await create({
          name: 'Alpha',
          aliases: [{ alias: 'A1', kind: 'acronym' }],
        });
        await create({
          name: 'Beta',
          aliases: [{ alias: 'B1', kind: 'acronym' }],
        });

        const result = await importCsv([
          'Alpha,Def.,group:sre,B1,,',
          'Beta,Def.,group:sre,A1,,',
        ]);

        expect(result.errors).toEqual([]);
        expect((await store.getTermBySlug('alpha'))!.aliases).toEqual([
          { alias: 'B1', kind: 'acronym' },
        ]);
      });

      it('reports every failing row and writes nothing', async () => {
        await create();

        const result = await importCsv([
          'New Term,Def.,group:sre,,,',
          'Objective,Def.,group:sre,,slo,',
          'Other,Def.,group:sre,,,Missing Term',
        ]);

        expect(result).toEqual({
          applied: false,
          summary: { created: 0, updated: 0, unchanged: 0 },
          rows: [],
          errors: [
            {
              row: 4,
              field: 'related',
              message:
                'Related term "Missing Term" is not in the file or the glossary',
            },
            {
              row: 3,
              field: 'synonyms',
              message:
                "'slo' is already the name or an alias of the term 'Service Level Objective'",
            },
          ],
        });
        await expect(store.listTerms()).resolves.toMatchObject({
          totalCount: 1,
        });
      });

      it('reports a dry run without writing it', async () => {
        const slo = await create();

        const result = await importCsv(
          [
            'Service Level Objective,Changed.,group:sre,SLO,,',
            'Import,Def.,group:sre,,,',
          ],
          true,
        );

        expect(result).toEqual({
          applied: false,
          summary: { created: 1, updated: 1, unchanged: 0 },
          rows: [
            {
              row: 2,
              name: 'Service Level Objective',
              action: 'update',
              slug: slo.slug,
              termId: slo.id,
            },
            // 'import' is a reserved slug.
            { row: 3, name: 'Import', action: 'create', slug: 'import-2' },
          ],
          errors: [],
        });
        await expect(store.getTerm(slo.id)).resolves.toEqual(slo);
        await expect(store.listTerms()).resolves.toMatchObject({
          totalCount: 1,
        });
      });
    });

    describe('deleteTerm', () => {
      it('soft-deletes a term and frees its names and slug', async () => {
        const sli = await create({
          name: 'Service Level Indicator',
          aliases: [],
        });
        const term = await create({ relatedTermIds: [sli.id] });

        await store.deleteTerm(term.id);

        await expect(store.getTerm(term.id)).resolves.toBeUndefined();
        await expect(
          store.getTermBySlug('service-level-objective'),
        ).resolves.toBeUndefined();
        await expect(store.listTerms()).resolves.toMatchObject({
          totalCount: 1,
        });
        await expect(store.getTerm(sli.id)).resolves.toMatchObject({
          relatedTerms: [],
        });
        await expect(store.listRevisions(term.id)).rejects.toThrow(
          NotFoundError,
        );
        await expect(
          store.getRevision(term.id, term.currentRevisionId),
        ).resolves.toBeUndefined();
        await expect(store.deleteTerm(term.id)).rejects.toThrow(NotFoundError);

        const again = await create();
        expect(again.slug).toBe('service-level-objective');

        const rows = await knex('glossary_term_revisions').where({
          term_id: term.id,
        });
        expect(rows).toHaveLength(1);
      });

      it('rejects a stale base revision', async () => {
        const term = await create();
        await store.updateTerm(term.id, {
          input: termInput({ definition: 'Edited.' }),
          baseRevisionId: term.currentRevisionId,
          authorRef: ALICE,
        });
        await expect(
          store.deleteTerm(term.id, { baseRevisionId: term.currentRevisionId }),
        ).rejects.toThrow(ConflictError);
        await expect(store.getTerm(term.id)).resolves.toBeDefined();
      });
    });

    describe('schema', () => {
      it('enforces unique names and aliases in the database', async () => {
        const term = await create();
        await expectUniqueViolation(
          knex('glossary_term_aliases').insert({
            term_id: term.id,
            alias: 'S.L.O.',
            kind: 'synonym',
            normalized_alias: 'slo',
            position: 9,
          }),
        );
      });
    });

    describe('revisions', () => {
      it("does not return another term's revisions", async () => {
        const a = await create();
        const b = await create({ name: 'Error budget', aliases: [] });
        await expect(
          store.getRevision(a.id, b.currentRevisionId),
        ).resolves.toBeUndefined();
      });
    });

    describe('change requests', () => {
      const CAROL = 'user:default/carol';

      function proposeUpdate(
        term: { id: string; currentRevisionId: string },
        overrides: Partial<TermInput> = {},
        authorRef = BOB,
      ) {
        return store.createChangeRequest({
          action: 'update',
          termId: term.id,
          baseRevisionId: term.currentRevisionId,
          proposed: termInput(overrides),
          comment: 'Clarify the definition',
          authorRef,
        });
      }

      it('records a proposal without changing the term', async () => {
        const term = await create();
        const request = await proposeUpdate(term, { definition: 'Better.' });

        expect(request).toEqual({
          id: expect.any(String),
          termId: term.id,
          action: 'update',
          proposed: termInput({ definition: 'Better.' }),
          baseRevisionId: term.currentRevisionId,
          status: 'open',
          authorRef: BOB,
          comment: 'Clarify the definition',
          reviewerRef: null,
          reviewComment: null,
          createdAt: expect.any(String),
          updatedAt: expect.any(String),
        });
        await expect(store.getChangeRequest(request.id)).resolves.toEqual(
          request,
        );
        await expect(store.getTerm(term.id)).resolves.toEqual(term);
      });

      it.each([
        ['create with a term', { action: 'create' as const, termId: 'x' }],
        [
          'create without content',
          { action: 'create' as const, proposed: undefined },
        ],
        [
          'update without a base',
          { action: 'update' as const, baseRevisionId: undefined },
        ],
        ['delete with content', { action: 'delete' as const }],
      ])('rejects a %s', async (_, overrides) => {
        const term = await create();
        const base: CreateChangeRequestOptions = {
          action: 'update',
          termId: term.id,
          baseRevisionId: term.currentRevisionId,
          proposed: termInput(),
          authorRef: BOB,
        };
        await expect(
          store.createChangeRequest({ ...base, ...overrides }),
        ).rejects.toThrow(InputError);
      });

      it('rejects a stale base, a missing term and a name collision', async () => {
        const term = await create();
        await store.updateTerm(term.id, {
          input: termInput({ definition: 'Edited.' }),
          baseRevisionId: term.currentRevisionId,
          authorRef: ALICE,
        });
        await expect(proposeUpdate(term)).rejects.toThrow(ConflictError);

        await expect(
          store.createChangeRequest({
            action: 'delete',
            termId: '0d3c1a62-4f51-4d8e-9f0c-1b2a3c4d5e6f',
            baseRevisionId: term.currentRevisionId,
            authorRef: BOB,
          }),
        ).rejects.toThrow(NotFoundError);

        const error = await store
          .createChangeRequest({
            action: 'create',
            proposed: termInput({
              name: 'Objective',
              aliases: [{ alias: 'S.L.O.', kind: 'acronym' }],
            }),
            authorRef: BOB,
          })
          .catch(e => e);
        expect(error).toBeInstanceOf(TermNameConflictError);
        expect(error.conflictingTerm.id).toBe(term.id);
      });

      it('allows one open request per author per term', async () => {
        const term = await create();
        const first = await proposeUpdate(term);
        await expect(proposeUpdate(term)).rejects.toThrow(
          'You already have an open change request',
        );
        await expect(proposeUpdate(term, {}, CAROL)).resolves.toBeDefined();

        await store.withdrawChangeRequest(first.id, { authorRef: BOB });
        await expect(proposeUpdate(term)).resolves.toBeDefined();
      });

      it('enforces one open request per author per term in the database', async () => {
        const term = await create();
        const request = await proposeUpdate(term);
        const row = await knex('glossary_change_requests')
          .where({ id: request.id })
          .first();
        await expectUniqueViolation(
          knex('glossary_change_requests').insert({
            ...row,
            id: '0d3c1a62-4f51-4d8e-9f0c-1b2a3c4d5e6f',
          }),
        );
      });

      it('approves an update, writing a linked revision', async () => {
        const term = await create();
        const request = await proposeUpdate(term, { definition: 'Better.' });

        const approved = await store.approveChangeRequest(request.id, {
          reviewerRef: ALICE,
          comment: 'Thanks',
        });

        expect(approved).toMatchObject({
          status: 'approved',
          reviewerRef: ALICE,
          reviewComment: 'Thanks',
        });
        const updated = await store.getTerm(term.id);
        expect(updated?.definition).toBe('Better.');
        await expect(
          store.getRevision(term.id, updated!.currentRevisionId),
        ).resolves.toMatchObject({
          authorRef: BOB,
          approvedBy: ALICE,
          changeRequestId: request.id,
        });
      });

      it('approves a new term and links the request to it', async () => {
        const request = await store.createChangeRequest({
          action: 'create',
          proposed: termInput(),
          authorRef: BOB,
        });
        expect(request.termId).toBeNull();

        const approved = await store.approveChangeRequest(request.id, {
          reviewerRef: ALICE,
        });

        const term = await store.getTerm(approved.termId!);
        expect(term).toMatchObject({
          name: 'Service Level Objective',
          createdBy: BOB,
        });
        await expect(
          store.getRevision(term!.id, term!.currentRevisionId),
        ).resolves.toMatchObject({
          authorRef: BOB,
          approvedBy: ALICE,
          changeRequestId: request.id,
        });
      });

      it('approves a deletion', async () => {
        const term = await create();
        const request = await store.createChangeRequest({
          action: 'delete',
          termId: term.id,
          baseRevisionId: term.currentRevisionId,
          authorRef: BOB,
        });
        await store.approveChangeRequest(request.id, { reviewerRef: ALICE });
        await expect(store.getTerm(term.id)).resolves.toBeUndefined();
      });

      it('leaves the request open when approval fails', async () => {
        const term = await create();
        const request = await proposeUpdate(term, { definition: 'Better.' });
        const other = await proposeUpdate(
          term,
          { definition: 'Other.' },
          CAROL,
        );
        await store.approveChangeRequest(other.id, { reviewerRef: ALICE });

        await expect(
          store.approveChangeRequest(request.id, { reviewerRef: ALICE }),
        ).rejects.toThrow(ConflictError);
        await expect(store.getChangeRequest(request.id)).resolves.toMatchObject(
          { status: 'open' },
        );
        await expect(store.getTerm(term.id)).resolves.toMatchObject({
          definition: 'Other.',
        });
      });

      it('rolls back a new term whose name was taken after the proposal', async () => {
        const request = await store.createChangeRequest({
          action: 'create',
          proposed: termInput(),
          authorRef: BOB,
        });
        const taken = await create({
          name: 'Service level objective',
          aliases: [],
        });

        const error = await store
          .approveChangeRequest(request.id, { reviewerRef: ALICE })
          .catch(e => e);
        expect(error).toBeInstanceOf(TermNameConflictError);
        expect(error.conflictingTerm.id).toBe(taken.id);
        await expect(store.listTerms()).resolves.toMatchObject({
          totalCount: 1,
        });
        await expect(store.getChangeRequest(request.id)).resolves.toMatchObject(
          { status: 'open', termId: null },
        );
      });

      it('rejects and withdraws open requests only', async () => {
        const term = await create();
        const rejected = await proposeUpdate(term);
        await expect(
          store.rejectChangeRequest(rejected.id, {
            reviewerRef: ALICE,
            comment: 'Not accurate',
          }),
        ).resolves.toMatchObject({
          status: 'rejected',
          reviewerRef: ALICE,
          reviewComment: 'Not accurate',
        });

        const withdrawn = await proposeUpdate(term);
        await expect(
          store.withdrawChangeRequest(withdrawn.id, { authorRef: CAROL }),
        ).rejects.toThrow(NotAllowedError);
        await expect(
          store.withdrawChangeRequest(withdrawn.id, { authorRef: BOB }),
        ).resolves.toMatchObject({ status: 'withdrawn', reviewerRef: null });

        for (const id of [rejected.id, withdrawn.id]) {
          await expect(
            store.approveChangeRequest(id, { reviewerRef: ALICE }),
          ).rejects.toThrow(/is (rejected|withdrawn), not open/);
          await expect(
            store.rejectChangeRequest(id, { reviewerRef: ALICE }),
          ).rejects.toThrow(ConflictError);
          await expect(
            store.withdrawChangeRequest(id, { authorRef: BOB }),
          ).rejects.toThrow(ConflictError);
        }
        await expect(
          store.approveChangeRequest('0d3c1a62-4f51-4d8e-9f0c-1b2a3c4d5e6f', {
            reviewerRef: ALICE,
          }),
        ).rejects.toThrow(NotFoundError);
      });

      it('lists and filters requests, newest first', async () => {
        const slo = await create();
        const budget = await create({
          name: 'Error budget',
          aliases: [],
          ownerRef: ALICE,
        });
        // Pause between requests so each has its own creation time.
        const tick = () => new Promise(resolve => setTimeout(resolve, 5));
        const first = await proposeUpdate(slo);
        await tick();
        const second = await proposeUpdate(
          budget,
          { name: 'Error budget', aliases: [] },
          CAROL,
        );
        await tick();
        const third = await store.createChangeRequest({
          action: 'create',
          proposed: termInput({ name: 'Toil', aliases: [] }),
          authorRef: CAROL,
        });
        await store.rejectChangeRequest(first.id, { reviewerRef: ALICE });

        const ids = async (options = {}) =>
          (await store.listChangeRequests(options)).items.map(r => r.id);

        await expect(ids()).resolves.toEqual([third.id, second.id, first.id]);
        await expect(ids({ status: 'open' })).resolves.toEqual([
          third.id,
          second.id,
        ]);
        await expect(ids({ termId: slo.id })).resolves.toEqual([first.id]);
        await expect(ids({ authorRef: CAROL })).resolves.toEqual([
          third.id,
          second.id,
        ]);
        await expect(
          store.listChangeRequests({ limit: 1, offset: 1 }),
        ).resolves.toMatchObject({ totalCount: 3, items: [{ id: second.id }] });

        // Alice owns the error budget term; Carol wrote both open requests.
        const ownedBy = (...values: string[]) => ({
          property: 'owner_ref' as const,
          values,
        });
        const reviewable = (
          userEntityRef: string,
          termAccess: GlossaryTermAccess,
          newTerms: boolean,
        ) => ids({ reviewableBy: { userEntityRef, termAccess, newTerms } });
        await expect(reviewable(ALICE, ownedBy(ALICE), false)).resolves.toEqual(
          [second.id],
        );
        await expect(reviewable(ALICE, ownedBy(ALICE), true)).resolves.toEqual([
          third.id,
          second.id,
        ]);
        await expect(reviewable(ALICE, 'none', true)).resolves.toEqual([
          third.id,
        ]);
        await expect(reviewable(ALICE, 'none', false)).resolves.toEqual([]);
        await expect(reviewable(ALICE, 'all', false)).resolves.toEqual([
          second.id,
        ]);
        await expect(reviewable(CAROL, 'all', true)).resolves.toEqual([]);

        // Requests for new terms are kept whatever the caller may read.
        await expect(ids({ readAccess: ownedBy(ALICE) })).resolves.toEqual([
          third.id,
          second.id,
        ]);
        await expect(ids({ readAccess: 'none' })).resolves.toEqual([third.id]);
        await expect(
          store.listChangeRequests({ readAccess: { not: ownedBy(ALICE) } }),
        ).resolves.toMatchObject({
          totalCount: 2,
          items: [{ id: third.id }, { id: first.id }],
        });
      });
    });
  });
});
