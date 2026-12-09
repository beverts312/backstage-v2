import { TestDatabaseId, TestDatabases } from '@backstage/backend-test-utils';
import { ConflictError, InputError, NotFoundError } from '@backstage/errors';
import { TermInput } from '@internal/backstage-plugin-glossary-common';
import { Knex } from 'knex';
import { DatabaseGlossaryStore } from './GlossaryStore';
import { applyDatabaseMigrations } from './migrations';

jest.setTimeout(60_000);

const ALICE = 'user:default/alice';
const BOB = 'user:default/bob';
const SRE = 'group:default/sre';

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
        await expect(
          knex('glossary_term_aliases').insert({
            term_id: term.id,
            alias: 'S.L.O.',
            kind: 'synonym',
            normalized_alias: 'slo',
            position: 9,
          }),
        ).rejects.toThrow();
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
  });
});
