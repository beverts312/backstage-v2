import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import {
  AuthorizePermissionRequest,
  AuthorizeResult,
} from '@backstage/plugin-permission-common';
import {
  CreatePageRequest,
  PageContent,
} from '@beverts312/backstage-plugin-pages-common';
import request from 'supertest';
import { pagesPlugin } from './plugin';

jest.setTimeout(60_000);

const ALICE = 'user:default/alice';
const ALICE_AUTH = mockCredentials.user.header(ALICE);
const BOB = 'user:default/bob';
const BOB_AUTH = mockCredentials.user.header(BOB);

/** Decides a permission for a user; `pageId` is set for page permissions. */
type Decide = (permission: string, userRef: string, pageId?: string) => boolean;

function doc(text: string): PageContent {
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

async function startBackend(decide: Decide = () => true) {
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
    authorize: jest.fn(
      async (requests: AuthorizePermissionRequest[], { credentials }) =>
        requests.map(r => ({
          result: decide(
            r.permission.name,
            credentials.principal.userEntityRef,
            r.resourceRef,
          )
            ? AuthorizeResult.ALLOW
            : AuthorizeResult.DENY,
        })),
    ) as any,
  });
  const { server } = await startTestBackend({
    features: [pagesPlugin, auditor.factory, permissions.factory],
  });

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

  async function publish(pageId: string) {
    await request(server)
      .post(`/api/pages/pages/${pageId}/publish`)
      .set('Authorization', ALICE_AUTH)
      .expect(200);
  }

  return { server, events, createPage, publish };
}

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
          entityRef: 'Component:payments',
          content: doc('Step one'),
        })
        .expect(201);

      expect(res.body).toEqual({
        page: expect.objectContaining({
          title: 'On-call Runbook',
          slug: 'on-call-runbook',
          parentId: null,
          entityRef: 'component:default/payments',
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
        entityRef: 'component:default/payments',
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
        await titles(`?entityRef=${encodeURIComponent('Component:payments')}`),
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
});
