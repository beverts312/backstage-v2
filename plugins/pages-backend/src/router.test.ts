import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import {
  AuthorizePermissionRequest,
  AuthorizeResult,
  PolicyDecision,
  QueryPermissionRequest,
  ResourcePermission,
} from '@backstage/plugin-permission-common';
import {
  CreatePageRequest,
  PageContent,
  pagesPageCreatePermission,
  pagesPageReadPermission,
  pagesPageUpdatePermission,
  pagesPermissions,
} from '@beverts312/backstage-plugin-pages-common';
import request from 'supertest';
import { createPageConditionalDecision, pageConditions } from './permissions';
import { pagesPlugin } from './plugin';

jest.setTimeout(60_000);

const ALICE = 'user:default/alice';
const ALICE_AUTH = mockCredentials.user.header(ALICE);
const BOB = 'user:default/bob';
const BOB_AUTH = mockCredentials.user.header(BOB);
/** In no groups. */
const DAVE = 'user:default/dave';
const DAVE_AUTH = mockCredentials.user.header(DAVE);
/** In `pages.admins`. */
const CAROL = 'user:default/carol';
const CAROL_AUTH = mockCredentials.user.header(CAROL);
const TEAM_A = 'group:default/team-a';
const ADMINS = 'group:default/page-admins';

/** The entity refs each user owns through: themselves and their groups. */
const OWNERSHIP: Record<string, string[]> = {
  [ALICE]: [ALICE],
  [BOB]: [BOB, TEAM_A],
  [CAROL]: [CAROL, ADMINS],
  [DAVE]: [DAVE],
};

function component(name: string, owner: string): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: { name, namespace: 'default' },
    spec: { type: 'service', owner },
    relations: [{ type: 'ownedBy', targetRef: owner }],
  };
}

/** `payments` is owned by team A; `billing` by Alice. */
const ENTITIES = [component('payments', TEAM_A), component('billing', ALICE)];

/** Decides a permission for a user (undefined for a service). */
type Policy = (permission: string, userRef?: string) => PolicyDecision;

/** Decides a permission for a user, allowing or denying it outright. */
type Decide = (permission: string, userRef?: string) => boolean;

const ALLOW: PolicyDecision = { result: AuthorizeResult.ALLOW };
const DENY: PolicyDecision = { result: AuthorizeResult.DENY };

function doc(text: string): PageContent {
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

async function startBackendWithPolicy(
  policy: Policy,
  assets: { maxSize?: number; allowedTypes?: string[] } = {},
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

  // Conditional decisions on one page are resolved by the plugin's own
  // apply-conditions endpoint, as the permission backend would.
  const self: { server?: any } = {};
  async function applyConditions(
    resourceRef: string,
    decision: PolicyDecision,
  ): Promise<PolicyDecision> {
    if (decision.result !== AuthorizeResult.CONDITIONAL) {
      return decision;
    }
    const res = await request(self.server)
      .post('/api/pages/.well-known/backstage/permissions/apply-conditions')
      .set('Authorization', mockCredentials.service.header())
      .send({
        items: [
          {
            id: '1',
            resourceRef,
            resourceType: decision.resourceType,
            conditions: decision.conditions,
          },
        ],
      })
      .expect(200);
    return { result: res.body.items[0].result };
  }

  const permissions = mockServices.permissions.mock({
    authorize: jest.fn(
      async (requests: AuthorizePermissionRequest[], { credentials }) =>
        Promise.all(
          requests.map(async r => {
            const decision = policy(
              r.permission.name,
              credentials.principal.userEntityRef,
            );
            if (decision.result !== AuthorizeResult.CONDITIONAL) {
              return decision;
            }
            return r.resourceRef
              ? applyConditions(r.resourceRef, decision)
              : DENY;
          }),
        ),
    ) as any,
    authorizeConditional: jest.fn(
      async (requests: QueryPermissionRequest[], { credentials }) =>
        requests.map(r =>
          policy(r.permission.name, credentials.principal.userEntityRef),
        ),
    ) as any,
  });
  const userInfo = mockServices.userInfo.mock({
    getUserInfo: async credentials => {
      const userEntityRef = (credentials.principal as { userEntityRef: string })
        .userEntityRef;
      return {
        userEntityRef,
        ownershipEntityRefs: OWNERSHIP[userEntityRef] ?? [userEntityRef],
      };
    },
  });
  const started = await startTestBackend({
    features: [
      pagesPlugin,
      auditor.factory,
      permissions.factory,
      userInfo.factory,
      // Requests without a token are anonymous, so that cookie tests count.
      mockServices.httpAuth.factory({
        defaultCredentials: mockCredentials.none(),
      }),
      catalogServiceMock.factory({ entities: ENTITIES }),
      mockServices.rootConfig.factory({
        data: {
          pages: {
            admins: [ADMINS],
            assets,
            labels: [
              {
                name: 'release-notes',
                ownerRef: TEAM_A,
                description: 'Shown in the release feed',
              },
            ],
          },
        },
      }),
    ],
  });
  const server = started.server;
  self.server = server;

  async function createPage(
    body: Partial<CreatePageRequest> = {},
    auth = ALICE_AUTH,
  ) {
    const res = await request(server)
      .post('/api/pages/pages')
      .set('Authorization', auth)
      .send({ title: 'Runbook', content: doc('Step one'), ...body })
      .expect(201);
    return res.body;
  }

  async function publish(pageId: string, auth = ALICE_AUTH) {
    await request(server)
      .post(`/api/pages/pages/${pageId}/publish`)
      .set('Authorization', auth)
      .expect(200);
  }

  return { server, events, createPage, publish };
}

async function startBackend(
  decide: Decide = () => true,
  assets?: Parameters<typeof startBackendWithPolicy>[1],
) {
  return startBackendWithPolicy(
    (permission, userRef) => (decide(permission, userRef) ? ALLOW : DENY),
    assets,
  );
}

/**
 * The rules the app policy will apply (#7): owners, entity owners and
 * grants, and anyone for published public pages.
 */
const pagesPolicy: Policy = (name, userRef) => {
  if (!userRef) {
    return DENY;
  }
  if (name === pagesPageCreatePermission.name) {
    return ALLOW;
  }
  const permission = pagesPermissions.find(
    p => p.name === name,
  ) as ResourcePermission<'pages-page'>;
  const claims = OWNERSHIP[userRef] ?? [userRef];
  const isOwner = pageConditions.isOwner({ claims });
  const isEntityOwner = pageConditions.isEntityOwner({ claims });
  if (name === pagesPageReadPermission.name) {
    return createPageConditionalDecision(permission, {
      anyOf: [
        isOwner,
        isEntityOwner,
        pageConditions.hasGrant({ claims, minRole: 'viewer' }),
        { allOf: [pageConditions.isPublished(), pageConditions.isPublic()] },
      ],
    });
  }
  const minRole = name === pagesPageUpdatePermission.name ? 'editor' : 'admin';
  return createPageConditionalDecision(permission, {
    anyOf: [
      isOwner,
      isEntityOwner,
      pageConditions.hasGrant({ claims, minRole }),
    ],
  });
};

/** Alice may do anything; Bob may only read and create. */
const aliceEditsBobReads: Decide = (permission, userRef) =>
  userRef === ALICE ||
  permission === 'pages.page.read' ||
  permission === 'pages.page.create';

describe('router', () => {
  it('serves an unauthenticated health check', async () => {
    const { server } = await startBackend();
    await request(server).get('/api/pages/health').expect(200, {
      status: 'ok',
    });
  });

  describe('POST /pages', () => {
    it('creates a draft page owned by the caller and audits it', async () => {
      const { server, events } = await startBackend();
      const res = await request(server)
        .post('/api/pages/pages')
        .set('Authorization', ALICE_AUTH)
        .send({
          title: '  On-call Runbook ',
          entityRef: 'Component:billing',
          content: doc('Step one'),
        })
        .expect(201);

      expect(res.body).toEqual({
        page: expect.objectContaining({
          title: 'On-call Runbook',
          slug: 'on-call-runbook',
          parentId: null,
          entityRef: 'component:default/billing',
          ownerRef: ALICE,
          visibility: 'public',
          status: 'draft',
          publishedRevisionId: null,
          createdBy: ALICE,
        }),
        revision: expect.objectContaining({
          title: 'On-call Runbook',
          authorRef: ALICE,
          content: doc('Step one'),
        }),
        isDraft: true,
      });
      expect(res.body.revision.id).toBe(res.body.page.latestRevisionId);
      expect(events).toEqual([
        {
          eventId: 'page-create',
          outcome: 'success',
          meta: {
            title: 'On-call Runbook',
            slug: 'on-call-runbook',
            pageId: res.body.page.id,
          },
        },
      ]);
    });

    it('defaults to empty content and numbers derived slugs', async () => {
      const { createPage } = await startBackend();
      const first = await createPage({ content: undefined });
      const second = await createPage();
      const third = await createPage();

      expect(first.revision.content).toEqual({
        type: 'doc',
        content: [{ type: 'paragraph' }],
      });
      expect([first, second, third].map(p => p.page.slug)).toEqual([
        'runbook',
        'runbook-2',
        'runbook-3',
      ]);
    });

    it('rejects an explicit slug that is taken under the same parent', async () => {
      const { server, createPage } = await startBackend();
      const parent = await createPage({ title: 'Parent' });
      await createPage({ slug: 'setup', parentId: parent.page.id });
      await createPage({ slug: 'setup' });

      const res = await request(server)
        .post('/api/pages/pages')
        .set('Authorization', ALICE_AUTH)
        .send({ title: 'Setup', slug: 'setup', parentId: parent.page.id })
        .expect(409);
      expect(res.body.error.name).toBe('ConflictError');
    });

    it('validates the body', async () => {
      const { server } = await startBackend();
      await request(server)
        .post('/api/pages/pages')
        .set('Authorization', ALICE_AUTH)
        .send({ title: '' })
        .expect(400);
      await request(server)
        .post('/api/pages/pages')
        .set('Authorization', ALICE_AUTH)
        .send({ title: 'Bad', slug: 'Not A Slug' })
        .expect(400);
      await request(server)
        .post('/api/pages/pages')
        .set('Authorization', ALICE_AUTH)
        .send({ title: 'Bad', content: { type: 'doc', content: [{}] } })
        .expect(400);
      await request(server)
        .post('/api/pages/pages')
        .set('Authorization', ALICE_AUTH)
        .send({ title: 'Bad', ownerRef: 'component:payments' })
        .expect(400);
    });

    it('requires a user with the create permission', async () => {
      const { server } = await startBackend(p => p !== 'pages.page.create');
      await request(server)
        .post('/api/pages/pages')
        .set('Authorization', ALICE_AUTH)
        .send({ title: 'Nope' })
        .expect(403);
      await request(server)
        .post('/api/pages/pages')
        .set('Authorization', mockCredentials.service.header())
        .send({ title: 'Nope' })
        .expect(403);
    });

    it('requires the parent to exist', async () => {
      const { server } = await startBackend();
      await request(server)
        .post('/api/pages/pages')
        .set('Authorization', ALICE_AUTH)
        .send({
          title: 'Orphan',
          parentId: '00000000-0000-4000-8000-000000000000',
        })
        .expect(404);
    });
  });

  describe('GET /pages/:pageId', () => {
    it('shows editors the latest draft and readers the published revision', async () => {
      const { server, createPage, publish } = await startBackend(
        aliceEditsBobReads,
      );
      const { page } = await createPage();

      // Never published: hidden from readers.
      await request(server)
        .get(`/api/pages/pages/${page.id}`)
        .set('Authorization', BOB_AUTH)
        .expect(404);

      await publish(page.id);
      await request(server)
        .put(`/api/pages/pages/${page.id}/content`)
        .set('Authorization', ALICE_AUTH)
        .send({ baseRevisionId: page.latestRevisionId, content: doc('Draft') })
        .expect(200);

      const asReader = await request(server)
        .get(`/api/pages/pages/${page.id}`)
        .set('Authorization', BOB_AUTH)
        .expect(200);
      expect(asReader.body.revision.content).toEqual(doc('Step one'));
      expect(asReader.body.isDraft).toBe(false);

      const asEditor = await request(server)
        .get(`/api/pages/pages/${page.id}`)
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(asEditor.body.revision.content).toEqual(doc('Draft'));
      expect(asEditor.body.isDraft).toBe(true);
    });

    it('hides pages the caller may not read', async () => {
      const { server, createPage, publish } = await startBackend(
        (permission, userRef) =>
          userRef === ALICE || permission !== 'pages.page.read',
      );
      const { page } = await createPage();
      await publish(page.id);
      await request(server)
        .get(`/api/pages/pages/${page.id}`)
        .set('Authorization', BOB_AUTH)
        .expect(404);
    });

    it('returns 404 for a missing page and 400 for a bad ID', async () => {
      const { server } = await startBackend();
      await request(server)
        .get('/api/pages/pages/00000000-0000-4000-8000-000000000000')
        .set('Authorization', ALICE_AUTH)
        .expect(404);
      await request(server)
        .get('/api/pages/pages/not-a-uuid')
        .set('Authorization', ALICE_AUTH)
        .expect(400);
    });
  });

  describe('GET /pages', () => {
    it('lists visible pages with filters and cursor pagination', async () => {
      const { server, createPage, publish } = await startBackend(
        aliceEditsBobReads,
      );
      const parent = await createPage({ title: 'A parent' });
      await publish(parent.page.id);
      const child = await createPage({
        title: 'B child',
        parentId: parent.page.id,
      });
      await publish(child.page.id);
      await createPage({ title: 'C draft' });
      const d = await createPage({
        title: 'D entity',
        entityRef: 'component:default/billing',
      });
      await publish(d.page.id);

      const titles = async (query: string, auth = ALICE_AUTH) =>
        (
          await request(server)
            .get(`/api/pages/pages${query}`)
            .set('Authorization', auth)
            .expect(200)
        ).body.items.map((p: { title: string }) => p.title);

      expect(await titles('')).toEqual([
        'A parent',
        'B child',
        'C draft',
        'D entity',
      ]);
      expect(await titles('', BOB_AUTH)).toEqual([
        'A parent',
        'B child',
        'D entity',
      ]);
      expect(await titles('?parentId=root')).toEqual([
        'A parent',
        'C draft',
        'D entity',
      ]);
      expect(await titles(`?parentId=${parent.page.id}`)).toEqual(['B child']);
      expect(
        await titles(`?entityRef=${encodeURIComponent('Component:billing')}`),
      ).toEqual(['D entity']);
      expect(await titles('?status=draft')).toEqual(['C draft']);

      const first = await request(server)
        .get('/api/pages/pages?limit=2')
        .set('Authorization', BOB_AUTH)
        .expect(200);
      expect(first.body.items.map((p: { title: string }) => p.title)).toEqual([
        'A parent',
        'B child',
      ]);
      expect(first.body.nextCursor).toEqual(expect.any(String));
      const second = await request(server)
        .get(`/api/pages/pages?limit=2&cursor=${first.body.nextCursor}`)
        .set('Authorization', BOB_AUTH)
        .expect(200);
      expect(second.body).toEqual({
        items: [expect.objectContaining({ title: 'D entity' })],
      });

      await request(server)
        .get('/api/pages/pages?cursor=garbage')
        .set('Authorization', BOB_AUTH)
        .expect(400);
    });
  });

  describe('labels', () => {
    it('lets anyone set standard labels, lowercased and deduplicated', async () => {
      const { server, createPage } = await startBackend();
      const { page } = await createPage({
        labels: ['News', 'news', 'ops'],
      });
      expect(page.labels).toEqual(['news', 'ops']);

      const res = await request(server)
        .patch(`/api/pages/pages/${page.id}`)
        .set('Authorization', ALICE_AUTH)
        .send({ labels: ['ops', 'infra'] })
        .expect(200);
      expect(res.body.labels).toEqual(['infra', 'ops']);
    });

    it('rejects invalid labels', async () => {
      const { server } = await startBackend();
      await request(server)
        .post('/api/pages/pages')
        .set('Authorization', ALICE_AUTH)
        .send({ title: 'Runbook', labels: ['Not a label!'] })
        .expect(400);
    });

    it('only lets the owner add a protected label', async () => {
      const { server, createPage } = await startBackend();
      await request(server)
        .post('/api/pages/pages')
        .set('Authorization', ALICE_AUTH)
        .send({ title: 'Runbook', labels: ['release-notes'] })
        .expect(403);

      // Bob is in team-a, which owns the label.
      const { page } = await createPage(
        { labels: ['release-notes', 'ops'] },
        BOB_AUTH,
      );
      expect(page.labels).toEqual(['ops', 'release-notes']);
    });

    it('only lets the owner remove a protected label', async () => {
      const { server, createPage } = await startBackend();
      const { page } = await createPage(
        { labels: ['release-notes'] },
        BOB_AUTH,
      );

      // Alice may edit the page, but not remove the label.
      await request(server)
        .patch(`/api/pages/pages/${page.id}`)
        .set('Authorization', ALICE_AUTH)
        .send({ labels: [] })
        .expect(403);
      // She may change other labels while it stays.
      const kept = await request(server)
        .patch(`/api/pages/pages/${page.id}`)
        .set('Authorization', ALICE_AUTH)
        .send({ labels: ['release-notes', 'ops'] })
        .expect(200);
      expect(kept.body.labels).toEqual(['ops', 'release-notes']);

      await request(server)
        .patch(`/api/pages/pages/${page.id}`)
        .set('Authorization', BOB_AUTH)
        .send({ labels: ['ops'] })
        .expect(200);
    });

    it('lists protected labels and the labels in use', async () => {
      const { server, createPage } = await startBackend();
      await createPage({ labels: ['ops'] });

      const res = await request(server)
        .get('/api/pages/labels')
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(res.body.items).toEqual([
        { name: 'ops', protected: false, canSet: true },
        {
          name: 'release-notes',
          protected: true,
          ownerRef: TEAM_A,
          description: 'Shown in the release feed',
          canSet: false,
        },
      ]);

      const bob = await request(server)
        .get('/api/pages/labels')
        .set('Authorization', BOB_AUTH)
        .expect(200);
      expect(bob.body.items[1].canSet).toBe(true);
    });

    it('filters and sorts a feed of published pages', async () => {
      const { server, createPage, publish } = await startBackend();
      const first = await createPage({ title: 'First', labels: ['news'] });
      const second = await createPage({
        title: 'Second',
        labels: ['news', 'ops'],
      });
      const draft = await createPage({ title: 'Draft', labels: ['news'] });
      await createPage({ title: 'Other', labels: ['ops'] });
      await publish(first.page.id);
      await publish(second.page.id);

      const titles = async (query: string, auth = BOB_AUTH) =>
        (
          await request(server)
            .get(`/api/pages/pages?${query}`)
            .set('Authorization', auth)
            .expect(200)
        ).body.items.map((p: { title: string }) => p.title);

      // Newest published first, then drafts.
      expect(await titles('labels=news&sort=published')).toEqual([
        'Second',
        'First',
        'Draft',
      ]);
      expect(await titles('labels=news%2Cops&match=all')).toEqual(['Second']);
      expect(await titles('labels=ops&sort=published')).toEqual([
        'Second',
        'Other',
      ]);
      expect(draft.page.publishedAt).toBeNull();
      const published = await request(server)
        .get(`/api/pages/pages/${second.page.id}`)
        .set('Authorization', BOB_AUTH)
        .expect(200);
      expect(published.body.page.publishedAt).toEqual(expect.any(String));
    });
  });

  describe('PATCH /pages/:pageId', () => {
    it('updates metadata and audits it', async () => {
      const { server, events, createPage } = await startBackend();
      const parent = await createPage({ title: 'Parent' });
      const { page } = await createPage();

      const res = await request(server)
        .patch(`/api/pages/pages/${page.id}`)
        .set('Authorization', ALICE_AUTH)
        .send({ title: 'Renamed', parentId: parent.page.id })
        .expect(200);
      expect(res.body).toMatchObject({
        title: 'Renamed',
        parentId: parent.page.id,
      });
      expect(events.at(-1)).toEqual({
        eventId: 'page-update',
        outcome: 'success',
        meta: { pageId: page.id, fields: 'title,parentId' },
      });

      const moved = await request(server)
        .patch(`/api/pages/pages/${page.id}`)
        .set('Authorization', ALICE_AUTH)
        .send({ parentId: null })
        .expect(200);
      expect(moved.body.parentId).toBeNull();
    });

    it('rejects an empty update and a cycle', async () => {
      const { server, createPage } = await startBackend();
      const parent = await createPage({ title: 'Parent' });
      const child = await createPage({ parentId: parent.page.id });

      await request(server)
        .patch(`/api/pages/pages/${parent.page.id}`)
        .set('Authorization', ALICE_AUTH)
        .send({})
        .expect(400);
      await request(server)
        .patch(`/api/pages/pages/${parent.page.id}`)
        .set('Authorization', ALICE_AUTH)
        .send({ parentId: child.page.id })
        .expect(409);
    });

    it('requires manageAccess to change the owner or visibility', async () => {
      const { server, createPage } = await startBackend(
        permission => permission !== 'pages.page.manageAccess',
      );
      const { page } = await createPage();
      await request(server)
        .patch(`/api/pages/pages/${page.id}`)
        .set('Authorization', ALICE_AUTH)
        .send({ visibility: 'restricted' })
        .expect(403);
      await request(server)
        .patch(`/api/pages/pages/${page.id}`)
        .set('Authorization', ALICE_AUTH)
        .send({ title: 'Fine' })
        .expect(200);
    });

    it('forbids readers from editing', async () => {
      const { server, createPage, publish } = await startBackend(
        aliceEditsBobReads,
      );
      const { page } = await createPage();
      await publish(page.id);
      await request(server)
        .patch(`/api/pages/pages/${page.id}`)
        .set('Authorization', BOB_AUTH)
        .send({ title: 'Hijacked' })
        .expect(403);
    });
  });

  describe('PUT /pages/:pageId/content', () => {
    it('saves a revision and rejects a stale base with 409', async () => {
      const { server, events, createPage } = await startBackend();
      const { page } = await createPage();

      const saved = await request(server)
        .put(`/api/pages/pages/${page.id}/content`)
        .set('Authorization', ALICE_AUTH)
        .send({
          baseRevisionId: page.latestRevisionId,
          title: 'Runbook v2',
          content: doc('Step two'),
          message: 'Second step',
        })
        .expect(200);
      expect(saved.body).toMatchObject({
        page: { title: 'Runbook v2' },
        revision: {
          title: 'Runbook v2',
          content: doc('Step two'),
          message: 'Second step',
          authorRef: ALICE,
        },
        isDraft: true,
      });
      expect(saved.body.page.latestRevisionId).toBe(saved.body.revision.id);

      const stale = await request(server)
        .put(`/api/pages/pages/${page.id}/content`)
        .set('Authorization', ALICE_AUTH)
        .send({ baseRevisionId: page.latestRevisionId, content: doc('Lost') })
        .expect(409);
      expect(stale.body.error.name).toBe('ConflictError');
      expect(events.slice(-2).map(e => [e.eventId, e.outcome])).toEqual([
        ['page-update', 'success'],
        ['page-update', 'fail'],
      ]);
    });

    it('validates the body', async () => {
      const { server, createPage } = await startBackend();
      const { page } = await createPage();
      await request(server)
        .put(`/api/pages/pages/${page.id}/content`)
        .set('Authorization', ALICE_AUTH)
        .send({ content: doc('No base') })
        .expect(400);
      await request(server)
        .put(`/api/pages/pages/${page.id}/content`)
        .set('Authorization', ALICE_AUTH)
        .send({
          baseRevisionId: page.latestRevisionId,
          content: { type: 'doc', content: [{ type: 'script' }] },
        })
        .expect(400);
    });
  });

  describe('publishing', () => {
    it('publishes the latest or a given revision, and unpublishes', async () => {
      const { server, events, createPage } = await startBackend();
      const { page } = await createPage();
      const first = page.latestRevisionId;
      await request(server)
        .put(`/api/pages/pages/${page.id}/content`)
        .set('Authorization', ALICE_AUTH)
        .send({ baseRevisionId: first, content: doc('Two') })
        .expect(200);

      const latest = await request(server)
        .post(`/api/pages/pages/${page.id}/publish`)
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(latest.body).toMatchObject({ status: 'published' });
      expect(latest.body.publishedRevisionId).toBe(
        latest.body.latestRevisionId,
      );

      const older = await request(server)
        .post(`/api/pages/pages/${page.id}/publish`)
        .set('Authorization', ALICE_AUTH)
        .send({ revisionId: first })
        .expect(200);
      expect(older.body.publishedRevisionId).toBe(first);

      const unpublished = await request(server)
        .post(`/api/pages/pages/${page.id}/unpublish`)
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(unpublished.body).toMatchObject({
        status: 'draft',
        publishedRevisionId: null,
      });
      expect(events.slice(-3).map(e => e.eventId)).toEqual([
        'page-publish',
        'page-publish',
        'page-unpublish',
      ]);

      await request(server)
        .post(`/api/pages/pages/${page.id}/publish`)
        .set('Authorization', ALICE_AUTH)
        .send({ revisionId: '00000000-0000-4000-8000-000000000000' })
        .expect(404);
    });

    it('requires the publish permission', async () => {
      const { server, createPage } = await startBackend(
        permission => permission !== 'pages.page.publish',
      );
      const { page } = await createPage();
      await request(server)
        .post(`/api/pages/pages/${page.id}/publish`)
        .set('Authorization', ALICE_AUTH)
        .expect(403);
    });
  });

  describe('revisions', () => {
    it('lists, reads and restores revisions', async () => {
      const { server, events, createPage } = await startBackend();
      const { page } = await createPage();
      const first = page.latestRevisionId;
      await request(server)
        .put(`/api/pages/pages/${page.id}/content`)
        .set('Authorization', ALICE_AUTH)
        .send({ baseRevisionId: first, title: 'Two', content: doc('Two') })
        .expect(200);

      const list = await request(server)
        .get(`/api/pages/pages/${page.id}/revisions`)
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(list.body.items).toHaveLength(2);
      expect(list.body.items[1]).toEqual({
        id: first,
        pageId: page.id,
        title: 'Runbook',
        authorRef: ALICE,
        message: null,
        createdAt: expect.any(String),
      });

      const revision = await request(server)
        .get(`/api/pages/pages/${page.id}/revisions/${first}`)
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(revision.body.content).toEqual(doc('Step one'));

      const restored = await request(server)
        .post(`/api/pages/pages/${page.id}/revisions/${first}/restore`)
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(restored.body).toMatchObject({
        page: { title: 'Runbook' },
        revision: {
          title: 'Runbook',
          content: doc('Step one'),
          message: `Restored revision ${first}`,
        },
        isDraft: true,
      });
      expect(restored.body.revision.id).not.toBe(first);
      expect(events.at(-1)).toMatchObject({
        eventId: 'page-restore',
        outcome: 'success',
        meta: { pageId: page.id, restoredRevisionId: first },
      });

      await request(server)
        .get(
          `/api/pages/pages/${page.id}/revisions/00000000-0000-4000-8000-000000000000`,
        )
        .set('Authorization', ALICE_AUTH)
        .expect(404);
    });

    it('are only available to editors', async () => {
      const { server, createPage, publish } = await startBackend(
        aliceEditsBobReads,
      );
      const { page } = await createPage();
      await publish(page.id);
      await request(server)
        .get(`/api/pages/pages/${page.id}/revisions`)
        .set('Authorization', BOB_AUTH)
        .expect(403);
      await request(server)
        .post(
          `/api/pages/pages/${page.id}/revisions/${page.latestRevisionId}/restore`,
        )
        .set('Authorization', BOB_AUTH)
        .expect(403);
    });
  });

  describe('DELETE /pages/:pageId', () => {
    it('deletes a page without children and audits it', async () => {
      const { server, events, createPage } = await startBackend();
      const parent = await createPage({ title: 'Parent' });
      const child = await createPage({ parentId: parent.page.id });

      await request(server)
        .delete(`/api/pages/pages/${parent.page.id}`)
        .set('Authorization', ALICE_AUTH)
        .expect(409);
      await request(server)
        .delete(`/api/pages/pages/${child.page.id}`)
        .set('Authorization', ALICE_AUTH)
        .expect(204);
      await request(server)
        .get(`/api/pages/pages/${child.page.id}`)
        .set('Authorization', ALICE_AUTH)
        .expect(404);
      expect(events.slice(-2).map(e => [e.eventId, e.outcome])).toEqual([
        ['page-delete', 'fail'],
        ['page-delete', 'success'],
      ]);
    });

    it('requires the delete permission', async () => {
      const { server, createPage } = await startBackend(
        permission => permission !== 'pages.page.delete',
      );
      const { page } = await createPage();
      await request(server)
        .delete(`/api/pages/pages/${page.id}`)
        .set('Authorization', ALICE_AUTH)
        .expect(403);
    });
  });

  describe('attaching pages to entities', () => {
    it('lets owners of the entity attach pages and records its owners', async () => {
      const { server, createPage } = await startBackendWithPolicy(pagesPolicy);
      const { page } = await createPage(
        { title: 'Payments', entityRef: 'component:payments' },
        BOB_AUTH,
      );

      // Team A owns the entity, so Bob's teammates may edit the page.
      const teammate = mockCredentials.user.header('user:default/erin');
      OWNERSHIP['user:default/erin'] = ['user:default/erin', TEAM_A];
      try {
        await request(server)
          .get(`/api/pages/pages/${page.id}`)
          .set('Authorization', teammate)
          .expect(200);
      } finally {
        delete OWNERSHIP['user:default/erin'];
      }
    });

    it('forbids attaching to an entity the user does not own', async () => {
      const { server } = await startBackendWithPolicy(pagesPolicy);
      const res = await request(server)
        .post('/api/pages/pages')
        .set('Authorization', DAVE_AUTH)
        .send({ title: 'Payments', entityRef: 'component:payments' })
        .expect(403);
      expect(res.body.error.message).toContain('component:default/payments');
    });

    it('lets pages.admins attach to any entity', async () => {
      const { createPage } = await startBackendWithPolicy(pagesPolicy);
      const { page } = await createPage(
        { title: 'Payments', entityRef: 'component:payments' },
        CAROL_AUTH,
      );
      expect(page.entityRef).toBe('component:default/payments');
    });

    it('rejects an entity that is not in the catalog', async () => {
      const { server } = await startBackendWithPolicy(pagesPolicy);
      await request(server)
        .post('/api/pages/pages')
        .set('Authorization', ALICE_AUTH)
        .send({ title: 'Ghost', entityRef: 'component:missing' })
        .expect(400);
    });
  });

  describe('grants', () => {
    it('reads and replaces grants and audits it', async () => {
      const { server, events, createPage } = await startBackend();
      const { page } = await createPage();

      await request(server)
        .get(`/api/pages/pages/${page.id}/grants`)
        .set('Authorization', ALICE_AUTH)
        .expect(200, { grants: [] });

      const res = await request(server)
        .put(`/api/pages/pages/${page.id}/grants`)
        .set('Authorization', ALICE_AUTH)
        .send({
          grants: [
            { principalRef: 'User:bob', role: 'editor' },
            { principalRef: 'group:team-a', role: 'viewer' },
          ],
        })
        .expect(200);
      expect(res.body).toEqual({
        grants: [
          { principalRef: TEAM_A, role: 'viewer' },
          { principalRef: BOB, role: 'editor' },
        ],
      });
      expect(events.at(-1)).toEqual({
        eventId: 'page-grants-update',
        outcome: 'success',
        meta: { pageId: page.id, grants: '2' },
      });
    });

    it('validates grants', async () => {
      const { server, createPage } = await startBackend();
      const { page } = await createPage();
      for (const grants of [
        [{ principalRef: 'component:payments', role: 'viewer' }],
        [{ principalRef: BOB, role: 'owner' }],
        [
          { principalRef: BOB, role: 'viewer' },
          { principalRef: 'user:bob', role: 'editor' },
        ],
      ]) {
        await request(server)
          .put(`/api/pages/pages/${page.id}/grants`)
          .set('Authorization', ALICE_AUTH)
          .send({ grants })
          .expect(400);
      }
    });
  });

  describe('with the pages rules', () => {
    /**
     * Pages by Alice: one of each kind a reader may or may not see. Bob is
     * in team A, which owns `payments`.
     */
    async function setup() {
      const backend = await startBackendWithPolicy(pagesPolicy);
      const { server, createPage, publish } = backend;
      const make = async (
        title: string,
        options: {
          visibility?: 'public' | 'restricted';
          published?: boolean;
          grants?: Array<{ principalRef: string; role: string }>;
          auth?: string;
          entityRef?: string;
        } = {},
      ) => {
        const auth = options.auth ?? ALICE_AUTH;
        const { page } = await createPage(
          {
            title,
            visibility: options.visibility ?? 'restricted',
            entityRef: options.entityRef,
          },
          auth,
        );
        if (options.published) {
          await publish(page.id, auth);
        }
        if (options.grants) {
          await request(server)
            .put(`/api/pages/pages/${page.id}/grants`)
            .set('Authorization', auth)
            .send({ grants: options.grants })
            .expect(200);
        }
        return page.id as string;
      };
      const ids = {
        publicPage: await make('Public', {
          visibility: 'public',
          published: true,
        }),
        publicDraft: await make('Public draft', { visibility: 'public' }),
        restricted: await make('Restricted', { published: true }),
        viewer: await make('Bob views', {
          published: true,
          grants: [{ principalRef: BOB, role: 'viewer' }],
        }),
        teamEditor: await make('Team edits', {
          grants: [{ principalRef: TEAM_A, role: 'editor' }],
        }),
        bobAdmin: await make('Bob admins', {
          grants: [{ principalRef: BOB, role: 'admin' }],
        }),
        entity: await make('Payments', {
          entityRef: 'component:payments',
          auth: CAROL_AUTH,
        }),
      };
      return { ...backend, ids };
    }

    async function listTitles(server: any, auth: string, query = '') {
      const res = await request(server)
        .get(`/api/pages/pages${query}`)
        .set('Authorization', auth)
        .expect(200);
      return res.body.items.map((p: { title: string }) => p.title);
    }

    it('lists only the pages each user may see, filtered in the query', async () => {
      const { server } = await setup();
      expect(await listTitles(server, BOB_AUTH)).toEqual([
        'Bob admins',
        'Bob views',
        'Payments',
        'Public',
        'Team edits',
      ]);
      expect(await listTitles(server, DAVE_AUTH)).toEqual(['Public']);
      expect(await listTitles(server, ALICE_AUTH)).toEqual([
        'Bob admins',
        'Bob views',
        'Public',
        'Public draft',
        'Restricted',
        'Team edits',
      ]);

      // Pagination is exact, as pages are filtered before the limit.
      const first = await request(server)
        .get('/api/pages/pages?limit=2')
        .set('Authorization', BOB_AUTH)
        .expect(200);
      expect(first.body.items).toHaveLength(2);
      const rest = await request(server)
        .get(`/api/pages/pages?limit=3&cursor=${first.body.nextCursor}`)
        .set('Authorization', BOB_AUTH)
        .expect(200);
      expect(rest.body.items).toHaveLength(3);
      expect(rest.body.nextCursor).toBeUndefined();
    });

    it('lists nothing for a user who may not read', async () => {
      const { server } = await setup();
      const res = await request(server)
        .get('/api/pages/pages')
        .set('Authorization', mockCredentials.service.header())
        .expect(200);
      expect(res.body).toEqual({ items: [] });
    });

    it('stops users without access from reading pages', async () => {
      const { server, ids } = await setup();
      for (const id of [ids.restricted, ids.publicDraft, ids.teamEditor]) {
        await request(server)
          .get(`/api/pages/pages/${id}`)
          .set('Authorization', DAVE_AUTH)
          .expect(404);
      }
      await request(server)
        .get(`/api/pages/pages/${ids.publicPage}`)
        .set('Authorization', DAVE_AUTH)
        .expect(200);
      await request(server)
        .get(`/api/pages/pages/${ids.viewer}`)
        .set('Authorization', BOB_AUTH)
        .expect(200);
    });

    it('stops users without access from editing pages', async () => {
      const { server, ids } = await setup();
      await request(server)
        .patch(`/api/pages/pages/${ids.publicPage}`)
        .set('Authorization', DAVE_AUTH)
        .send({ title: 'Hijacked' })
        .expect(403);
      await request(server)
        .patch(`/api/pages/pages/${ids.viewer}`)
        .set('Authorization', BOB_AUTH)
        .send({ title: 'Hijacked' })
        .expect(403);
      await request(server)
        .patch(`/api/pages/pages/${ids.restricted}`)
        .set('Authorization', BOB_AUTH)
        .send({ title: 'Hijacked' })
        .expect(404);

      // Editors may edit but not publish, delete or manage access.
      await request(server)
        .patch(`/api/pages/pages/${ids.teamEditor}`)
        .set('Authorization', BOB_AUTH)
        .send({ title: 'Team edits, edited' })
        .expect(200);
      await request(server)
        .post(`/api/pages/pages/${ids.teamEditor}/publish`)
        .set('Authorization', BOB_AUTH)
        .expect(403);
      await request(server)
        .delete(`/api/pages/pages/${ids.teamEditor}`)
        .set('Authorization', BOB_AUTH)
        .expect(403);
    });

    it('lets only page admins manage grants', async () => {
      const { server, ids } = await setup();
      await request(server)
        .get(`/api/pages/pages/${ids.teamEditor}/grants`)
        .set('Authorization', BOB_AUTH)
        .expect(403);
      await request(server)
        .put(`/api/pages/pages/${ids.publicPage}/grants`)
        .set('Authorization', DAVE_AUTH)
        .send({ grants: [] })
        .expect(403);
      await request(server)
        .get(`/api/pages/pages/${ids.restricted}/grants`)
        .set('Authorization', DAVE_AUTH)
        .expect(404);

      const res = await request(server)
        .put(`/api/pages/pages/${ids.bobAdmin}/grants`)
        .set('Authorization', BOB_AUTH)
        .send({ grants: [{ principalRef: DAVE, role: 'viewer' }] })
        .expect(200);
      expect(res.body.grants).toEqual([{ principalRef: DAVE, role: 'viewer' }]);

      // Bob gave his own admin grant away. Dave may only view the page,
      // which is not published yet, so it stays hidden from him.
      await request(server)
        .get(`/api/pages/pages/${ids.bobAdmin}/grants`)
        .set('Authorization', BOB_AUTH)
        .expect(404);
      expect(await listTitles(server, DAVE_AUTH)).toEqual(['Public']);
    });

    it("lets a group's members read a restricted page shared with it", async () => {
      const { server, ids } = await setup();
      await request(server)
        .get(`/api/pages/pages/${ids.restricted}`)
        .set('Authorization', BOB_AUTH)
        .expect(404);

      await request(server)
        .put(`/api/pages/pages/${ids.restricted}/grants`)
        .set('Authorization', ALICE_AUTH)
        .send({ grants: [{ principalRef: TEAM_A, role: 'viewer' }] })
        .expect(200);

      // Bob is in team A: he may read the published page, but not edit it.
      const res = await request(server)
        .get(`/api/pages/pages/${ids.restricted}`)
        .set('Authorization', BOB_AUTH)
        .expect(200);
      expect(res.body.page.title).toBe('Restricted');
      expect(res.body.isDraft).toBe(false);
      expect(await listTitles(server, BOB_AUTH)).toContain('Restricted');
      await request(server)
        .patch(`/api/pages/pages/${ids.restricted}`)
        .set('Authorization', BOB_AUTH)
        .send({ title: 'Hijacked' })
        .expect(403);
      // Dave is not in the group, so the page stays hidden from him.
      await request(server)
        .get(`/api/pages/pages/${ids.restricted}`)
        .set('Authorization', DAVE_AUTH)
        .expect(404);
    });
  });

  describe('assets', () => {
    const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);

    function upload(
      server: any,
      pageId: string,
      {
        auth = ALICE_AUTH,
        data = PNG,
        filename = 'diagram.png',
        contentType = 'image/png',
      } = {},
    ) {
      return request(server)
        .post(`/api/pages/pages/${pageId}/assets`)
        .set('Authorization', auth)
        .attach('file', data, { filename, contentType });
    }

    it('uploads an asset and serves it to readers', async () => {
      const { server, events, createPage, publish } = await startBackend(
        aliceEditsBobReads,
      );
      const page = await createPage();
      await publish(page.page.id);

      const res = await upload(server, page.page.id).expect(201);
      expect(res.body).toEqual({
        id: expect.any(String),
        pageId: page.page.id,
        filename: 'diagram.png',
        mimeType: 'image/png',
        size: PNG.length,
        createdBy: ALICE,
        createdAt: expect.any(String),
      });
      expect(events).toContainEqual({
        eventId: 'asset-upload',
        outcome: 'success',
        meta: expect.objectContaining({
          pageId: page.page.id,
          assetId: res.body.id,
          mimeType: 'image/png',
        }),
      });

      const got = await request(server)
        .get(`/api/pages/assets/${res.body.id}`)
        .set('Authorization', BOB_AUTH)
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(Buffer.compare(got.body, PNG)).toBe(0);
      expect(got.headers).toMatchObject({
        'content-type': 'image/png',
        'content-disposition':
          'inline; filename="diagram.png"; filename*=UTF-8\'\'diagram.png',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; sandbox",
        'cache-control': 'private, no-cache',
      });

      await request(server)
        .get(`/api/pages/assets/${res.body.id}`)
        .set('Authorization', BOB_AUTH)
        .set('If-None-Match', got.headers.etag)
        .expect(304);
    });

    it('serves assets with the user cookie, but takes uploads only with a token', async () => {
      // Anyone signed in may do anything.
      const { server, createPage, publish } = await startBackend(
        (_permission, userRef) => userRef !== undefined,
      );
      const page = await createPage();
      await publish(page.page.id);
      const { body: asset } = await upload(server, page.page.id).expect(201);

      await request(server)
        .get(`/api/pages/assets/${asset.id}`)
        .set('Cookie', mockCredentials.limitedUser.cookie(BOB))
        .expect(200);
      await request(server)
        .post(`/api/pages/pages/${page.page.id}/assets`)
        .set('Cookie', mockCredentials.limitedUser.cookie(ALICE))
        .attach('file', PNG, { filename: 'a.png', contentType: 'image/png' })
        .expect(401);
      await request(server).get(`/api/pages/assets/${asset.id}`).expect(401);
    });

    it('serves files other than raster images as downloads', async () => {
      const { server, createPage } = await startBackend();
      const page = await createPage();
      const { body: asset } = await upload(server, page.page.id, {
        data: Buffer.from('a,b\n'),
        filename: '../../Résumé "final".csv',
        contentType: 'text/csv; charset=utf-8',
      }).expect(201);
      expect(asset).toMatchObject({
        filename: 'Résumé "final".csv',
        mimeType: 'text/csv',
      });

      const res = await request(server)
        .get(`/api/pages/assets/${asset.id}`)
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(res.headers['content-disposition']).toBe(
        'attachment; filename="R_sum_ _final_.csv"; ' +
          "filename*=UTF-8''R%C3%A9sum%C3%A9%20%22final%22.csv",
      );
    });

    it('rejects uploads over the limit, of other types or without a file', async () => {
      const { server, events, createPage } = await startBackend(undefined, {
        maxSize: 4,
        allowedTypes: ['image/*'],
      });
      const page = await createPage();

      const tooBig = await upload(server, page.page.id).expect(400);
      expect(tooBig.body.error.message).toMatch(/larger than 4 bytes/);
      const badType = await upload(server, page.page.id, {
        data: Buffer.from('<p>'),
        filename: 'x.html',
        contentType: 'text/html',
      }).expect(400);
      expect(badType.body.error.message).toMatch(
        /files of type text\/html are not allowed/,
      );
      await upload(server, page.page.id, {
        data: Buffer.from('gif'),
        filename: 'x.gif',
        contentType: 'image/gif',
      }).expect(201);
      const none = await request(server)
        .post(`/api/pages/pages/${page.page.id}/assets`)
        .set('Authorization', ALICE_AUTH)
        .field('other', 'value')
        .expect(400);
      expect(none.body.error.name).toBe('InputError');
      expect(
        events.filter(e => e.eventId === 'asset-upload').map(e => e.outcome),
      ).toEqual(['success']);
    });

    it('only takes uploads from editors of the page', async () => {
      const { server, createPage, publish } = await startBackend(
        aliceEditsBobReads,
      );
      const page = await createPage();
      await upload(server, page.page.id, { auth: BOB_AUTH }).expect(404);
      await publish(page.page.id);
      await upload(server, page.page.id, { auth: BOB_AUTH }).expect(403);
      await upload(server, '00000000-0000-4000-8000-000000000000').expect(404);
    });

    it('hides assets of pages the caller may not see', async () => {
      const { server, createPage, publish } = await startBackendWithPolicy(
        pagesPolicy,
      );
      const restricted = await createPage({ visibility: 'restricted' });
      await publish(restricted.page.id);
      const draft = await createPage({ title: 'Draft' });
      const restrictedAsset = (await upload(server, restricted.page.id)).body;
      const draftAsset = (await upload(server, draft.page.id)).body;

      for (const id of [restrictedAsset.id, draftAsset.id]) {
        await request(server)
          .get(`/api/pages/assets/${id}`)
          .set('Authorization', ALICE_AUTH)
          .expect(200);
        const res = await request(server)
          .get(`/api/pages/assets/${id}`)
          .set('Authorization', DAVE_AUTH)
          .expect(404);
        expect(res.body.error.message).toBe(`Asset ${id} not found`);
      }

      await request(server)
        .delete(`/api/pages/pages/${draft.page.id}`)
        .set('Authorization', ALICE_AUTH)
        .expect(204);
      await request(server)
        .get(`/api/pages/assets/${draftAsset.id}`)
        .set('Authorization', ALICE_AUTH)
        .expect(404);
    });
  });
});
