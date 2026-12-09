import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import {
  BackstageCredentials,
  BackstageUserPrincipal,
} from '@backstage/backend-plugin-api';
import {
  AuthorizePermissionRequest,
  AuthorizeResult,
  Permission,
  PolicyDecision,
  QueryPermissionRequest,
  isResourcePermission,
} from '@backstage/plugin-permission-common';
import { PermissionPolicy } from '@backstage/plugin-permission-node';
import {
  GLOSSARY_TERM_RESOURCE_TYPE,
  TermInput,
  glossaryTermReadPermission,
} from '@beverts312/backstage-plugin-glossary-common';
import request from 'supertest';
import {
  createGlossaryTermConditionalDecision,
  glossaryTermConditions,
} from './permissions';
import { glossaryPlugin } from './plugin';

jest.setTimeout(60_000);

// Alice is in the SRE group, which owns the terms below. Bob and Carol are
// other users; Dana is a glossary admin, who creates the terms.
const ALICE = 'user:default/alice';
const BOB = 'user:default/bob';
const CAROL = 'user:default/carol';
const DANA = 'user:default/dana';
const SRE = 'group:default/sre';

const auth = (userRef: string) => mockCredentials.user.header(userRef);

function termInput(overrides: Partial<TermInput> = {}): TermInput {
  return {
    name: 'Service Level Objective',
    definition: 'A target value for a service level indicator.',
    aliases: [{ alias: 'SLO', kind: 'acronym' }],
    relatedTermIds: [],
    ownerRef: SRE,
    ...overrides,
  };
}

type Override = (
  permissionName: string,
  userRef?: string,
) => PolicyDecision | undefined;

/**
 * The app policy's glossary rules, with Dana as the only admin. `override`
 * replaces a decision for one test.
 */
function testPolicy(override: Override): PermissionPolicy {
  return {
    async handle({ permission }, user) {
      const userRef = user?.info.userEntityRef;
      const overridden = override(permission.name, userRef);
      if (overridden) {
        return overridden;
      }
      if (permission.name === 'glossary.term.read') {
        return { result: AuthorizeResult.ALLOW };
      }
      if (!user) {
        return { result: AuthorizeResult.DENY };
      }
      if (
        permission.name === 'glossary.changeRequest.create' ||
        userRef === DANA
      ) {
        return { result: AuthorizeResult.ALLOW };
      }
      if (isResourcePermission(permission, GLOSSARY_TERM_RESOURCE_TYPE)) {
        return createGlossaryTermConditionalDecision(
          permission,
          glossaryTermConditions.isTermOwner({
            claims: user.info.ownershipEntityRefs,
          }),
        );
      }
      return { result: AuthorizeResult.DENY };
    },
  };
}

/**
 * Runs the glossary with a permissions service that asks `testPolicy`, as
 * the permission backend does. Conditional decisions on one term are
 * resolved by the glossary's own apply-conditions endpoint.
 */
async function startBackend(override: Override = () => undefined) {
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
  const userInfo = mockServices.userInfo.mock({
    getUserInfo: jest.fn(async (credentials: BackstageCredentials) => {
      const userEntityRef = (credentials.principal as BackstageUserPrincipal)
        .userEntityRef;
      return {
        userEntityRef,
        ownershipEntityRefs:
          userEntityRef === ALICE ? [ALICE, SRE] : [userEntityRef],
      };
    }),
  });
  const policy = testPolicy(override);
  // Set once the backend has started; used to resolve conditions.
  const started: { server?: Parameters<typeof request>[0] } = {};
  const decide = async (
    { permission }: { permission: Permission },
    credentials: BackstageCredentials,
  ) => {
    const principal = credentials.principal as Partial<BackstageUserPrincipal>;
    return policy.handle(
      { permission },
      principal.userEntityRef
        ? {
            credentials,
            info: await userInfo.getUserInfo(credentials),
          }
        : undefined,
    );
  };
  const permissions = mockServices.permissions.mock({
    authorizeConditional: jest.fn(
      async (
        requests: QueryPermissionRequest[],
        options: { credentials: BackstageCredentials },
      ) => Promise.all(requests.map(r => decide(r, options.credentials))),
    ) as any,
    authorize: jest.fn(
      async (
        requests: AuthorizePermissionRequest[],
        options: { credentials: BackstageCredentials },
      ) =>
        Promise.all(
          requests.map(async r => {
            const decision = await decide(r, options.credentials);
            if (decision.result !== AuthorizeResult.CONDITIONAL) {
              return decision;
            }
            if (!started.server) {
              throw new Error('Backend has not started yet');
            }
            const res = await request(started.server)
              .post(
                '/api/glossary/.well-known/backstage/permissions/apply-conditions',
              )
              .set('Authorization', mockCredentials.service.header())
              .send({
                items: [
                  {
                    id: '1',
                    resourceRef: r.resourceRef,
                    resourceType: decision.resourceType,
                    conditions: decision.conditions,
                  },
                ],
              })
              .expect(200);
            return { result: res.body.items[0].result };
          }),
        ),
    ) as any,
  });
  const { server } = await startTestBackend({
    features: [
      glossaryPlugin,
      auditor.factory,
      permissions.factory,
      userInfo.factory,
    ],
  });
  started.server = server;

  const api = {
    async createTerm(overrides: Partial<TermInput> = {}) {
      const res = await request(server)
        .post('/api/glossary/terms')
        .set('Authorization', auth(DANA))
        .send(termInput(overrides))
        .expect(201);
      return res.body;
    },
    propose(userRef: string, body: object) {
      return request(server)
        .post('/api/glossary/change-requests')
        .set('Authorization', auth(userRef))
        .send(body);
    },
    review(
      userRef: string,
      id: string,
      action: 'approve' | 'reject' | 'withdraw',
      body?: object,
    ) {
      const req = request(server)
        .post(`/api/glossary/change-requests/${id}/${action}`)
        .set('Authorization', auth(userRef));
      return body ? req.send(body) : req;
    },
    get(userRef: string, path: string) {
      return request(server)
        .get(`/api/glossary${path}`)
        .set('Authorization', auth(userRef));
    },
  };

  return { server, events, api };
}

describe('change requests', () => {
  it('proposes, approves and records an edit', async () => {
    const { api, events } = await startBackend();
    const term = await api.createTerm();

    const proposed = await api
      .propose(BOB, {
        action: 'update',
        termId: term.id,
        baseRevisionId: term.currentRevisionId,
        proposed: termInput({ definition: 'Better.', ownerRef: 'group:sre' }),
        comment: 'Clarify',
      })
      .expect(201);
    expect(proposed.body).toMatchObject({
      termId: term.id,
      action: 'update',
      status: 'open',
      authorRef: BOB,
      comment: 'Clarify',
      proposed: { definition: 'Better.', ownerRef: SRE },
    });

    // The term is unchanged until the request is approved.
    await api
      .get(BOB, `/terms/${term.id}`)
      .expect(200)
      .expect(res => expect(res.body.definition).toBe(term.definition));

    const approved = await api
      .review(ALICE, proposed.body.id, 'approve', { comment: 'Thanks' })
      .expect(200);
    expect(approved.body).toMatchObject({
      status: 'approved',
      reviewerRef: ALICE,
      reviewComment: 'Thanks',
    });

    const updated = await api.get(BOB, `/terms/${term.id}`).expect(200);
    expect(updated.body.definition).toBe('Better.');
    await api
      .get(BOB, `/terms/${term.id}/revisions/${updated.body.currentRevisionId}`)
      .expect(200)
      .expect(res =>
        expect(res.body).toMatchObject({
          authorRef: BOB,
          approvedBy: ALICE,
          changeRequestId: proposed.body.id,
        }),
      );

    expect(events.slice(-2)).toEqual([
      {
        eventId: 'change-request-propose',
        outcome: 'success',
        meta: {
          action: 'update',
          termId: term.id,
          changeRequestId: proposed.body.id,
        },
      },
      {
        eventId: 'change-request-approve',
        outcome: 'success',
        meta: {
          action: 'update',
          changeRequestId: proposed.body.id,
          termId: term.id,
        },
      },
    ]);
  });

  it('lets an admin approve a new term, and not an owner', async () => {
    const { api } = await startBackend();
    const proposed = await api
      .propose(BOB, { action: 'create', proposed: termInput() })
      .expect(201);
    expect(proposed.body.termId).toBeNull();

    await api.review(ALICE, proposed.body.id, 'approve').expect(403);
    const approved = await api
      .review(DANA, proposed.body.id, 'approve')
      .expect(200);

    await api
      .get(BOB, `/terms/${approved.body.termId}`)
      .expect(200)
      .expect(res =>
        expect(res.body).toMatchObject({
          name: 'Service Level Objective',
          createdBy: BOB,
        }),
      );
  });

  it('approves a deletion', async () => {
    const { api } = await startBackend();
    const term = await api.createTerm();
    const proposed = await api
      .propose(BOB, {
        action: 'delete',
        termId: term.slug,
        baseRevisionId: term.currentRevisionId,
      })
      .expect(400);
    expect(proposed.body.error.message).toContain('termId');

    const deletion = await api
      .propose(BOB, {
        action: 'delete',
        termId: term.id,
        baseRevisionId: term.currentRevisionId,
      })
      .expect(201);
    await api.review(DANA, deletion.body.id, 'approve').expect(200);
    await api.get(BOB, `/terms/${term.id}`).expect(404);
  });

  it('lets owners and admins edit directly, and others only propose', async () => {
    const { api, server } = await startBackend();
    const term = await api.createTerm();
    const edit = (userRef: string, baseRevisionId: string) =>
      request(server)
        .put(`/api/glossary/terms/${term.id}`)
        .set('Authorization', auth(userRef))
        .send({
          term: termInput({ definition: `Edited by ${userRef}.` }),
          baseRevisionId,
        });

    await edit(BOB, term.currentRevisionId).expect(403);
    await request(server)
      .delete(`/api/glossary/terms/${term.id}`)
      .set('Authorization', auth(BOB))
      .expect(403);
    await request(server)
      .post('/api/glossary/terms')
      .set('Authorization', auth(ALICE))
      .send(termInput({ name: 'Toil', aliases: [] }))
      .expect(403);
    await api
      .propose(BOB, {
        action: 'update',
        termId: term.id,
        baseRevisionId: term.currentRevisionId,
        proposed: termInput({ definition: 'Better.' }),
      })
      .expect(201);

    // Alice owns the term through the SRE group; Dana is an admin.
    const byOwner = await edit(ALICE, term.currentRevisionId).expect(200);
    await edit(DANA, byOwner.body.currentRevisionId).expect(200);
  });

  it('decides who may review', async () => {
    const { api } = await startBackend();
    const term = await api.createTerm();
    const proposed = await api
      .propose(BOB, {
        action: 'update',
        termId: term.id,
        baseRevisionId: term.currentRevisionId,
        proposed: termInput({ definition: 'Better.' }),
      })
      .expect(201);
    const id = proposed.body.id;

    await api.review(BOB, id, 'approve').expect(403);
    await api.review(CAROL, id, 'reject', { comment: 'No' }).expect(403);
    await api.review(CAROL, id, 'withdraw').expect(403);

    // Alice owns the term through the SRE group; Dana is an admin.
    const asAdmin = await api
      .review(DANA, id, 'reject', { comment: 'Not accurate' })
      .expect(200);
    expect(asAdmin.body).toMatchObject({
      status: 'rejected',
      reviewerRef: DANA,
      reviewComment: 'Not accurate',
    });
  });

  it('requires a comment to reject', async () => {
    const { api } = await startBackend();
    const proposed = await api
      .propose(BOB, { action: 'create', proposed: termInput() })
      .expect(201);
    await api.review(DANA, proposed.body.id, 'reject').expect(400);
    await api
      .review(DANA, proposed.body.id, 'reject', { comment: '' })
      .expect(400);
  });

  it('withdraws, and refuses transitions from a final status', async () => {
    const { api, events } = await startBackend();
    const term = await api.createTerm();
    const proposed = await api
      .propose(BOB, {
        action: 'update',
        termId: term.id,
        baseRevisionId: term.currentRevisionId,
        proposed: termInput({ definition: 'Better.' }),
      })
      .expect(201);
    const id = proposed.body.id;

    await api
      .review(BOB, id, 'withdraw')
      .expect(200)
      .expect(res => expect(res.body.status).toBe('withdrawn'));
    expect(events.at(-1)).toMatchObject({
      eventId: 'change-request-withdraw',
      outcome: 'success',
    });

    const res = await api.review(ALICE, id, 'approve').expect(409);
    expect(res.body.error.message).toContain('is withdrawn, not open');
    expect(events.at(-1)).toMatchObject({
      eventId: 'change-request-approve',
      outcome: 'fail',
    });
    await api.review(ALICE, id, 'reject', { comment: 'No' }).expect(409);
    await api.review(BOB, id, 'withdraw').expect(409);
  });

  it('returns 409 for a stale base revision', async () => {
    const { api, server } = await startBackend();
    const term = await api.createTerm();
    const proposed = await api
      .propose(BOB, {
        action: 'update',
        termId: term.id,
        baseRevisionId: term.currentRevisionId,
        proposed: termInput({ definition: 'Better.' }),
      })
      .expect(201);

    await request(server)
      .put(`/api/glossary/terms/${term.id}`)
      .set('Authorization', auth(ALICE))
      .send({
        term: termInput({ definition: 'Edited directly.' }),
        baseRevisionId: term.currentRevisionId,
      })
      .expect(200);

    const res = await api
      .review(ALICE, proposed.body.id, 'approve')
      .expect(409);
    expect(res.body.error.message).toContain('has changed since revision');
    await api
      .get(BOB, `/change-requests/${proposed.body.id}`)
      .expect(200)
      .expect(r => expect(r.body.status).toBe('open'));

    // Proposing against the old revision is refused too.
    await api
      .propose(CAROL, {
        action: 'delete',
        termId: term.id,
        baseRevisionId: term.currentRevisionId,
      })
      .expect(409);
  });

  it('returns 409 with the conflicting term for a name collision', async () => {
    const { api } = await startBackend();
    const proposed = await api
      .propose(BOB, { action: 'create', proposed: termInput() })
      .expect(201);
    const taken = await api.createTerm({ name: 'S.L.O', aliases: [] });

    const res = await api.review(DANA, proposed.body.id, 'approve').expect(409);
    expect(res.body.conflictingTerm).toEqual({
      id: taken.id,
      slug: taken.slug,
      name: taken.name,
    });

    const early = await api
      .propose(CAROL, {
        action: 'create',
        proposed: termInput({ name: 'slo', aliases: [] }),
      })
      .expect(409);
    expect(early.body.conflictingTerm.id).toBe(taken.id);
    expect(early.body.conflictingAlias).toBe('slo');
  });

  it('allows one open request per author per term', async () => {
    const { api } = await startBackend();
    const term = await api.createTerm();
    const body = {
      action: 'update',
      termId: term.id,
      baseRevisionId: term.currentRevisionId,
      proposed: termInput({ definition: 'Better.' }),
    };
    await api.propose(BOB, body).expect(201);
    const res = await api.propose(BOB, body).expect(409);
    expect(res.body.error.message).toContain(
      'You already have an open change request',
    );
    await api.propose(CAROL, body).expect(201);
  });

  it('validates proposals', async () => {
    const { api } = await startBackend();
    await api.propose(BOB, { action: 'rename' }).expect(400);
    await api.propose(BOB, { action: 'create' }).expect(400);
    const res = await api
      .propose(BOB, {
        action: 'create',
        proposed: termInput({ ownerRef: 'component:api' }),
      })
      .expect(400);
    expect(res.body.error.message).toContain('proposed.ownerRef');
    await api
      .propose(BOB, {
        action: 'update',
        termId: '0d3c1a62-4f51-4d8e-9f0c-1b2a3c4d5e6f',
        baseRevisionId: '0d3c1a62-4f51-4d8e-9f0c-1b2a3c4d5e6f',
        proposed: termInput(),
      })
      .expect(404);
  });

  it('requires the create permission and a user to propose', async () => {
    const { api, server } = await startBackend(name =>
      name === 'glossary.changeRequest.create'
        ? { result: AuthorizeResult.DENY }
        : undefined,
    );
    await api
      .propose(BOB, { action: 'create', proposed: termInput() })
      .expect(403);
    await request(server)
      .post('/api/glossary/change-requests')
      .set('Authorization', mockCredentials.service.header())
      .send({ action: 'create', proposed: termInput() })
      .expect(403);
  });

  it('lists requests by author, term, status and reviewability', async () => {
    const { api } = await startBackend();
    const slo = await api.createTerm();
    const budget = await api.createTerm({
      name: 'Error budget',
      aliases: [],
      ownerRef: CAROL,
    });
    const onSlo = await api
      .propose(BOB, {
        action: 'update',
        termId: slo.id,
        baseRevisionId: slo.currentRevisionId,
        proposed: termInput({ definition: 'Better.' }),
      })
      .expect(201);
    // Pause between requests so each has its own creation time.
    const tick = () => new Promise(resolve => setTimeout(resolve, 5));
    await tick();
    const onBudget = await api
      .propose(BOB, {
        action: 'delete',
        termId: budget.id,
        baseRevisionId: budget.currentRevisionId,
      })
      .expect(201);
    await tick();
    const newTerm = await api
      .propose(CAROL, {
        action: 'create',
        proposed: termInput({ name: 'Toil', aliases: [] }),
      })
      .expect(201);

    const ids = async (userRef: string, query: string) => {
      const res = await api
        .get(userRef, `/change-requests${query}`)
        .expect(200);
      return res.body.items.map((r: { id: string }) => r.id);
    };

    await expect(ids(BOB, '')).resolves.toEqual([
      newTerm.body.id,
      onBudget.body.id,
      onSlo.body.id,
    ]);
    await expect(
      ids(BOB, `?authorRef=${encodeURIComponent('user:bob')}`),
    ).resolves.toEqual([onBudget.body.id, onSlo.body.id]);
    await expect(ids(BOB, `?termId=${slo.id}`)).resolves.toEqual([
      onSlo.body.id,
    ]);
    await expect(ids(BOB, '?status=approved')).resolves.toEqual([]);

    // Alice owns SLO through SRE; Carol owns the error budget but wrote the
    // new-term request; Dana is an admin.
    await expect(ids(ALICE, '?reviewable=true')).resolves.toEqual([
      onSlo.body.id,
    ]);
    await expect(ids(CAROL, '?reviewable=true')).resolves.toEqual([
      onBudget.body.id,
    ]);
    await expect(ids(DANA, '?reviewable=true')).resolves.toEqual([
      newTerm.body.id,
      onBudget.body.id,
      onSlo.body.id,
    ]);
    await expect(ids(BOB, '?reviewable=true')).resolves.toEqual([]);
  });

  it('hides requests on terms the caller may not read', async () => {
    // Carol may read only terms she owns.
    const { api } = await startBackend((name, userRef) =>
      name === 'glossary.term.read' && userRef === CAROL
        ? createGlossaryTermConditionalDecision(
            glossaryTermReadPermission,
            glossaryTermConditions.isTermOwner({ claims: [CAROL] }),
          )
        : undefined,
    );
    const term = await api.createTerm();
    const proposed = await api
      .propose(BOB, {
        action: 'update',
        termId: term.id,
        baseRevisionId: term.currentRevisionId,
        proposed: termInput({ definition: 'Better.' }),
      })
      .expect(201);

    await api.get(CAROL, `/change-requests/${proposed.body.id}`).expect(404);
    await api
      .get(CAROL, '/change-requests')
      .expect(200, { items: [], totalCount: 0 });
    await api.get(BOB, `/change-requests/${proposed.body.id}`).expect(200);
  });
});
