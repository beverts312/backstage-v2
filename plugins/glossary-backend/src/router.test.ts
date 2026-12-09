import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import {
  AuthorizePermissionRequest,
  AuthorizeResult,
  PolicyDecision,
  QueryPermissionRequest,
} from '@backstage/plugin-permission-common';
import { TermInput } from '@beverts312/backstage-plugin-glossary-common';
import request from 'supertest';
import { glossaryTermConditions } from './permissions';
import { glossaryPlugin } from './plugin';

jest.setTimeout(60_000);

const ALICE = 'user:default/alice';
const ALICE_AUTH = mockCredentials.user.header(ALICE);
const SERVICE_AUTH = mockCredentials.service.header();

type Decide = (permissionName: string, resourceRef?: string) => boolean;

/** Overrides the decision for a whole permission, e.g. to make it conditional. */
type DecideConditional = (permissionName: string) => PolicyDecision | undefined;

function termInput(overrides: Partial<TermInput> = {}): TermInput {
  return {
    name: 'Service Level Objective',
    definition: 'A target value for a service level indicator.',
    aliases: [{ alias: 'SLO', kind: 'acronym' }],
    relatedTermIds: [],
    ownerRef: 'group:default/sre',
    ...overrides,
  };
}

async function startBackend(
  decide: Decide = () => true,
  decideConditional: DecideConditional = () => undefined,
) {
  const events: Array<{ eventId: string; outcome: string; meta?: object }> = [];
  const auditor = mockServices.auditor.mock({
    createEvent: jest.fn(async ({ eventId, meta }) => ({
      success: async (options?: { meta?: object }) => {
        events.push({
          eventId,
          outcome: 'success',
          meta: { ...meta, ...options?.meta },
        });
      },
      fail: async () => {
        events.push({ eventId, outcome: 'fail', meta });
      },
    })),
  });
  const permissions = mockServices.permissions.mock({
    authorize: jest.fn(async (requests: AuthorizePermissionRequest[]) =>
      requests.map(r => ({
        result: decide(r.permission.name, r.resourceRef)
          ? AuthorizeResult.ALLOW
          : AuthorizeResult.DENY,
      })),
    ) as any,
    authorizeConditional: jest.fn(async (requests: QueryPermissionRequest[]) =>
      requests.map(
        r =>
          decideConditional(r.permission.name) ?? {
            result: decide(r.permission.name)
              ? AuthorizeResult.ALLOW
              : AuthorizeResult.DENY,
          },
      ),
    ) as any,
  });
  const { server } = await startTestBackend({
    features: [glossaryPlugin, auditor.factory, permissions.factory],
  });

  async function createTerm(overrides: Partial<TermInput> = {}) {
    const res = await request(server)
      .post('/api/glossary/terms')
      .set('Authorization', ALICE_AUTH)
      .send(termInput(overrides))
      .expect(201);
    return res.body;
  }

  return { server, events, createTerm };
}

describe('router', () => {
  it('serves an unauthenticated health check', async () => {
    const { server } = await startBackend();
    await request(server)
      .get('/api/glossary/health')
      .expect(200, { status: 'ok' });
  });

  describe('POST /terms', () => {
    it('creates a term as the calling user and audits it', async () => {
      const { server, events } = await startBackend();
      const res = await request(server)
        .post('/api/glossary/terms')
        .set('Authorization', ALICE_AUTH)
        .send(
          termInput({
            name: '  Service Level Objective ',
            ownerRef: 'group:sre',
          }),
        )
        .expect(201);

      expect(res.body).toMatchObject({
        slug: 'service-level-objective',
        name: 'Service Level Objective',
        aliases: [{ alias: 'SLO', kind: 'acronym' }],
        ownerRef: 'group:default/sre',
        createdBy: ALICE,
      });
      expect(events).toEqual([
        {
          eventId: 'term-create',
          outcome: 'success',
          meta: { name: 'Service Level Objective', termId: res.body.id },
        },
      ]);
    });

    it('rejects a request that does not match the spec', async () => {
      const { server } = await startBackend();
      const { definition, ...missing } = termInput();
      const res = await request(server)
        .post('/api/glossary/terms')
        .set('Authorization', ALICE_AUTH)
        .send(missing)
        .expect(400);
      expect(res.body.error).toMatchObject({ name: 'InputError' });
      expect(res.body.error.message).toContain('definition');

      await request(server)
        .post('/api/glossary/terms')
        .set('Authorization', ALICE_AUTH)
        .send({ ...termInput(), slug: 'slo' })
        .expect(400);
    });

    it('rejects input that fails validation', async () => {
      const { server } = await startBackend();
      const res = await request(server)
        .post('/api/glossary/terms')
        .set('Authorization', ALICE_AUTH)
        .send(
          termInput({
            aliases: [{ alias: 'service-level objective', kind: 'synonym' }],
          }),
        )
        .expect(400);
      expect(res.body.error.message).toContain('aliases.0.alias');

      const owner = await request(server)
        .post('/api/glossary/terms')
        .set('Authorization', ALICE_AUTH)
        .send(termInput({ ownerRef: 'component:default/api' }))
        .expect(400);
      expect(owner.body.error.message).toContain(
        'ownerRef: Must be a reference to a user or group entity',
      );
    });

    it('answers a name collision with 409 and the conflicting term', async () => {
      const { server, events, createTerm } = await startBackend();
      const existing = await createTerm();

      const res = await request(server)
        .post('/api/glossary/terms')
        .set('Authorization', ALICE_AUTH)
        .send(
          termInput({
            name: 'Objective',
            aliases: [{ alias: 's.l.o.', kind: 'acronym' }],
          }),
        )
        .expect(409);

      expect(res.body).toMatchObject({
        error: {
          name: 'ConflictError',
          message:
            "'s.l.o.' is already the name or an alias of the term 'Service Level Objective'",
        },
        response: { statusCode: 409 },
        conflictingTerm: {
          id: existing.id,
          slug: existing.slug,
          name: existing.name,
        },
        conflictingAlias: 's.l.o.',
      });
      expect(events.at(-1)).toMatchObject({
        eventId: 'term-create',
        outcome: 'fail',
      });
    });

    it('requires a user', async () => {
      const { server } = await startBackend();
      await request(server)
        .post('/api/glossary/terms')
        .set('Authorization', mockCredentials.none.header())
        .send(termInput())
        .expect(401);
      await request(server)
        .post('/api/glossary/terms')
        .set('Authorization', SERVICE_AUTH)
        .send(termInput())
        .expect(403);
    });

    it('requires the create permission', async () => {
      const { server } = await startBackend(
        name => name !== 'glossary.term.create',
      );
      await request(server)
        .post('/api/glossary/terms')
        .set('Authorization', ALICE_AUTH)
        .send(termInput())
        .expect(403);
    });
  });

  describe('POST /terms/import', () => {
    const CSV = [
      'name,definition,owner,acronyms,related',
      'Service Level Objective,A target.,group:sre,SLO,Error Budget',
      'Error Budget,Allowed unreliability.,group:sre,,',
    ].join('\n');

    function importTerms(
      server: Parameters<typeof request>[0],
      body: object,
      auth = ALICE_AUTH,
    ) {
      return request(server)
        .post('/api/glossary/terms/import')
        .set('Authorization', auth)
        .send(body);
    }

    it('previews, then applies an import and audits both', async () => {
      const { server, events } = await startBackend();

      const preview = await importTerms(server, {
        csv: CSV,
        dryRun: true,
      }).expect(200);
      expect(preview.body).toEqual({
        applied: false,
        summary: { created: 2, updated: 0, unchanged: 0 },
        rows: [
          {
            row: 2,
            name: 'Service Level Objective',
            action: 'create',
            slug: 'service-level-objective',
          },
          {
            row: 3,
            name: 'Error Budget',
            action: 'create',
            slug: 'error-budget',
          },
        ],
        errors: [],
      });
      await request(server)
        .get('/api/glossary/terms/error-budget')
        .set('Authorization', ALICE_AUTH)
        .expect(404);

      const res = await importTerms(server, { csv: CSV }).expect(200);
      expect(res.body).toMatchObject({
        applied: true,
        summary: { created: 2, updated: 0, unchanged: 0 },
      });
      const term = await request(server)
        .get('/api/glossary/terms/error-budget')
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(term.body).toMatchObject({
        createdBy: ALICE,
        relatedTerms: [{ name: 'Service Level Objective' }],
      });

      expect(events).toEqual([
        {
          eventId: 'term-import',
          outcome: 'success',
          meta: {
            rows: '2',
            dryRun: 'true',
            applied: 'false',
            created: '2',
            updated: '0',
            unchanged: '0',
            errors: '0',
          },
        },
        {
          eventId: 'term-import',
          outcome: 'success',
          meta: expect.objectContaining({ dryRun: 'false', applied: 'true' }),
        },
      ]);
    });

    it('returns parse errors without touching the store', async () => {
      const { server, events } = await startBackend();
      const res = await importTerms(server, {
        csv: 'name,definition\nA,B',
      }).expect(200);
      expect(res.body).toEqual({
        applied: false,
        summary: { created: 0, updated: 0, unchanged: 0 },
        rows: [],
        errors: [
          { row: 1, field: 'owner', message: 'Missing the "owner" column' },
        ],
      });
      expect(events).toEqual([]);
    });

    it('returns conflicts with existing terms as row errors', async () => {
      const { server, createTerm } = await startBackend();
      await createTerm({
        name: 'Other',
        aliases: [{ alias: 'Error Budget', kind: 'synonym' }],
      });

      const res = await importTerms(server, { csv: CSV }).expect(200);
      expect(res.body).toMatchObject({
        applied: false,
        rows: [],
        errors: [
          {
            row: 3,
            field: 'name',
            message: expect.stringContaining("the term 'Other'"),
          },
        ],
      });
    });

    it('accepts a CSV larger than the default body limit', async () => {
      const { server } = await startBackend();
      const definition = 'x'.repeat(15_000);
      const csv = [
        'name,definition,owner',
        ...Array.from(
          { length: 20 },
          (_, i) => `Term ${i},${definition},user:a`,
        ),
      ].join('\n');
      const res = await importTerms(server, { csv, dryRun: true }).expect(200);
      expect(res.body.summary.created).toBe(20);
    });

    it('requires a user and the create permission', async () => {
      const { server } = await startBackend(
        name => name !== 'glossary.term.create',
      );
      await importTerms(server, { csv: CSV }).expect(403);
      await importTerms(server, { csv: CSV }, SERVICE_AUTH).expect(403);
    });

    it('rejects a body that does not match the spec', async () => {
      const { server } = await startBackend();
      await importTerms(server, { csv: CSV, extra: true }).expect(400);
      await importTerms(server, { dryRun: true }).expect(400);
    });
  });

  describe('GET /terms', () => {
    it('lists, searches, filters and pages terms', async () => {
      const { server, createTerm } = await startBackend();
      await createTerm();
      await createTerm({ name: 'Error budget', aliases: [], ownerRef: ALICE });
      await createTerm({
        name: '99th percentile',
        aliases: [{ alias: 'p99', kind: 'acronym' }],
      });

      const list = (query: string) =>
        request(server)
          .get(`/api/glossary/terms${query}`)
          .set('Authorization', ALICE_AUTH)
          .expect(200)
          .then(res => ({
            names: res.body.items.map((t: { name: string }) => t.name),
            totalCount: res.body.totalCount,
          }));

      await expect(list('')).resolves.toEqual({
        names: ['99th percentile', 'Error budget', 'Service Level Objective'],
        totalCount: 3,
      });
      await expect(list('?limit=1&offset=1')).resolves.toEqual({
        names: ['Error budget'],
        totalCount: 3,
      });
      await expect(list('?q=P99')).resolves.toMatchObject({
        names: ['99th percentile'],
      });
      await expect(list('?letter=E')).resolves.toMatchObject({
        names: ['Error budget'],
      });
      await expect(list('?letter=%23')).resolves.toMatchObject({
        names: ['99th percentile'],
      });
      await expect(
        list(`?ownerRef=${encodeURIComponent('user:alice')}`),
      ).resolves.toMatchObject({
        names: ['Error budget'],
      });
    });

    it('allows service callers', async () => {
      const { server } = await startBackend();
      await request(server)
        .get('/api/glossary/terms')
        .set('Authorization', SERVICE_AUTH)
        .expect(200, { items: [], totalCount: 0 });
    });

    it.each([
      ['?letter=ab'],
      ['?limit=0'],
      ['?limit=many'],
      ['?ownerRef=component%3Aapi'],
      ['?unknown=1'],
    ])('rejects the query %s', async query => {
      const { server } = await startBackend();
      await request(server)
        .get(`/api/glossary/terms${query}`)
        .set('Authorization', ALICE_AUTH)
        .expect(400);
    });

    it('filters terms by a conditional read decision', async () => {
      const { server, createTerm } = await startBackend(undefined, name =>
        name === 'glossary.term.read'
          ? {
              result: AuthorizeResult.CONDITIONAL,
              pluginId: 'glossary',
              resourceType: 'glossary-term',
              conditions: glossaryTermConditions.isTermOwner({
                claims: ['group:default/Platform'],
              }),
            }
          : undefined,
      );
      await createTerm();
      await createTerm({
        name: 'Error budget',
        aliases: [],
        ownerRef: 'group:default/platform',
      });

      const res = await request(server)
        .get('/api/glossary/terms')
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(res.body).toMatchObject({
        items: [{ name: 'Error budget' }],
        totalCount: 1,
      });
    });
  });

  describe('GET /terms/:termRef', () => {
    it('gets a term by ID or slug, with related terms', async () => {
      const { server, createTerm } = await startBackend();
      const sli = await createTerm({
        name: 'Service Level Indicator',
        aliases: [],
      });
      const slo = await createTerm({ relatedTermIds: [sli.id] });

      const byId = await request(server)
        .get(`/api/glossary/terms/${slo.id.toUpperCase()}`)
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(byId.body).toEqual(slo);
      expect(byId.body.relatedTerms).toEqual([
        { id: sli.id, slug: sli.slug, name: sli.name },
      ]);

      await request(server)
        .get('/api/glossary/terms/service-level-objective')
        .set('Authorization', ALICE_AUTH)
        .expect(200, slo);
    });

    it('returns 404 for a missing or unreadable term', async () => {
      const { server, createTerm } = await startBackend(
        name => name !== 'glossary.term.read',
      );
      await request(server)
        .get('/api/glossary/terms/nope')
        .set('Authorization', ALICE_AUTH)
        .expect(404);

      const term = await createTerm();
      await request(server)
        .get(`/api/glossary/terms/${term.slug}`)
        .set('Authorization', ALICE_AUTH)
        .expect(404);
    });
  });

  describe('PUT /terms/:termRef', () => {
    it('updates a term and audits it', async () => {
      const { server, events, createTerm } = await startBackend();
      const term = await createTerm();

      const res = await request(server)
        .put(`/api/glossary/terms/${term.slug}`)
        .set('Authorization', ALICE_AUTH)
        .send({
          term: termInput({ definition: 'Updated.' }),
          baseRevisionId: term.currentRevisionId,
        })
        .expect(200);

      expect(res.body).toMatchObject({ id: term.id, definition: 'Updated.' });
      expect(res.body.currentRevisionId).not.toBe(term.currentRevisionId);
      expect(events.at(-1)).toEqual({
        eventId: 'term-update',
        outcome: 'success',
        meta: {
          termId: term.id,
          baseRevisionId: term.currentRevisionId,
        },
      });
    });

    it('returns 409 for a stale base revision', async () => {
      const { server, createTerm } = await startBackend();
      const term = await createTerm();
      const update = (definition: string) =>
        request(server)
          .put(`/api/glossary/terms/${term.id}`)
          .set('Authorization', ALICE_AUTH)
          .send({
            term: termInput({ definition }),
            baseRevisionId: term.currentRevisionId,
          });

      await update('First.').expect(200);
      const res = await update('Second.').expect(409);
      expect(res.body.error.name).toBe('ConflictError');
      expect(res.body.conflictingTerm).toBeUndefined();
    });

    it('returns 409 with the conflicting term for a name collision', async () => {
      const { server, createTerm } = await startBackend();
      const slo = await createTerm();
      const budget = await createTerm({ name: 'Error budget', aliases: [] });

      const res = await request(server)
        .put(`/api/glossary/terms/${budget.id}`)
        .set('Authorization', ALICE_AUTH)
        .send({
          term: termInput({
            name: 'Error budget',
            aliases: [{ alias: 'SLO', kind: 'synonym' }],
          }),
          baseRevisionId: budget.currentRevisionId,
        })
        .expect(409);
      expect(res.body.conflictingTerm).toEqual({
        id: slo.id,
        slug: slo.slug,
        name: slo.name,
      });
      expect(res.body.conflictingAlias).toBe('SLO');
    });

    it('rejects invalid input', async () => {
      const { server, createTerm } = await startBackend();
      const term = await createTerm();
      await request(server)
        .put(`/api/glossary/terms/${term.id}`)
        .set('Authorization', ALICE_AUTH)
        .send({ term: termInput() })
        .expect(400);
      const res = await request(server)
        .put(`/api/glossary/terms/${term.id}`)
        .set('Authorization', ALICE_AUTH)
        .send({
          term: termInput({ name: '...' }),
          baseRevisionId: term.currentRevisionId,
        })
        .expect(400);
      expect(res.body.error.message).toContain('term.name');
    });

    it('requires the update permission', async () => {
      const { server, createTerm } = await startBackend(
        name => name !== 'glossary.term.update',
      );
      const term = await createTerm();
      await request(server)
        .put(`/api/glossary/terms/${term.id}`)
        .set('Authorization', ALICE_AUTH)
        .send({ term: termInput(), baseRevisionId: term.currentRevisionId })
        .expect(403);
    });
  });

  describe('DELETE /terms/:termRef', () => {
    it('deletes a term and audits it', async () => {
      const { server, events, createTerm } = await startBackend();
      const term = await createTerm();

      await request(server)
        .delete(`/api/glossary/terms/${term.id}`)
        .set('Authorization', ALICE_AUTH)
        .expect(204);
      await request(server)
        .get(`/api/glossary/terms/${term.id}`)
        .set('Authorization', ALICE_AUTH)
        .expect(404);
      expect(events.at(-1)).toEqual({
        eventId: 'term-delete',
        outcome: 'success',
        meta: { termId: term.id },
      });
    });

    it('requires the delete permission', async () => {
      const { server, createTerm } = await startBackend(
        name => name !== 'glossary.term.delete',
      );
      const term = await createTerm();
      await request(server)
        .delete(`/api/glossary/terms/${term.id}`)
        .set('Authorization', ALICE_AUTH)
        .expect(403);
    });
  });

  describe('revisions', () => {
    it('lists and gets revisions', async () => {
      const { server, createTerm } = await startBackend();
      const term = await createTerm();
      const updated = await request(server)
        .put(`/api/glossary/terms/${term.id}`)
        .set('Authorization', ALICE_AUTH)
        .send({
          term: termInput({ definition: 'Updated.' }),
          baseRevisionId: term.currentRevisionId,
        })
        .expect(200);

      const list = await request(server)
        .get(`/api/glossary/terms/${term.slug}/revisions?limit=1`)
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(list.body).toMatchObject({
        totalCount: 2,
        items: [{ id: updated.body.currentRevisionId }],
      });

      const revision = await request(server)
        .get(
          `/api/glossary/terms/${term.id}/revisions/${term.currentRevisionId}`,
        )
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(revision.body).toMatchObject({
        id: term.currentRevisionId,
        termId: term.id,
        snapshot: termInput(),
        authorRef: ALICE,
      });
    });

    it('rejects a malformed or unknown revision ID', async () => {
      const { server, createTerm } = await startBackend();
      const term = await createTerm();
      await request(server)
        .get(`/api/glossary/terms/${term.id}/revisions/latest`)
        .set('Authorization', ALICE_AUTH)
        .expect(400);
      await request(server)
        .get(
          `/api/glossary/terms/${term.id}/revisions/0d3c1a62-4f51-4d8e-9f0c-1b2a3c4d5e6f`,
        )
        .set('Authorization', ALICE_AUTH)
        .expect(404);
    });
  });
});
