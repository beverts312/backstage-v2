import { mockApis } from '@backstage/frontend-test-utils';
import { ResponseError } from '@backstage/errors';
import { PagesClient } from './PagesClient';

const BASE = 'http://localhost:7007/api/pages';

function setup(response: Response = jsonResponse({ ok: true })) {
  const fetch = jest.fn(async () => response);
  const client = new PagesClient({
    discoveryApi: mockApis.discovery({ baseUrl: 'http://localhost:7007' }),
    fetchApi: { fetch } as any,
  });
  return { client, fetch };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('PagesClient', () => {
  it('lists pages with query parameters', async () => {
    const { client, fetch } = setup(jsonResponse({ items: [] }));
    await expect(
      client.listPages({
        parentId: 'root',
        entityRef: 'component:default/a b',
        limit: 10,
      }),
    ).resolves.toEqual({ items: [] });
    expect(fetch).toHaveBeenCalledWith(
      `${BASE}/pages?parentId=root&entityRef=component%3Adefault%2Fa+b&limit=10`,
      { method: 'GET' },
    );
  });

  it('sends JSON bodies', async () => {
    const { client, fetch } = setup();
    await client.savePageContent('p1', {
      baseRevisionId: 'r1',
      content: { type: 'doc' },
    });
    expect(fetch).toHaveBeenCalledWith(`${BASE}/pages/p1/content`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseRevisionId: 'r1', content: { type: 'doc' } }),
    });
  });

  it.each([
    ['getPage', (c: PagesClient) => c.getPage('p/1'), 'GET', '/pages/p%2F1'],
    [
      'updatePage',
      (c: PagesClient) => c.updatePage('p1', { title: 'T' }),
      'PATCH',
      '/pages/p1',
    ],
    [
      'publishPage',
      (c: PagesClient) => c.publishPage('p1', 'r2'),
      'POST',
      '/pages/p1/publish',
    ],
    [
      'unpublishPage',
      (c: PagesClient) => c.unpublishPage('p1'),
      'POST',
      '/pages/p1/unpublish',
    ],
    [
      'listRevisions',
      (c: PagesClient) => c.listRevisions('p1', { limit: 5 }),
      'GET',
      '/pages/p1/revisions?limit=5',
    ],
    [
      'getRevision',
      (c: PagesClient) => c.getRevision('p1', 'r1'),
      'GET',
      '/pages/p1/revisions/r1',
    ],
    [
      'restoreRevision',
      (c: PagesClient) => c.restoreRevision('p1', 'r1'),
      'POST',
      '/pages/p1/revisions/r1/restore',
    ],
    [
      'getGrants',
      (c: PagesClient) => c.getGrants('p1'),
      'GET',
      '/pages/p1/grants',
    ],
    [
      'putGrants',
      (c: PagesClient) => c.putGrants('p1', []),
      'PUT',
      '/pages/p1/grants',
    ],
  ])('%s calls %s %s', async (_name, call, method, path) => {
    const { client, fetch } = setup();
    await call(client);
    expect(fetch).toHaveBeenCalledWith(
      `${BASE}${path}`,
      expect.objectContaining({ method }),
    );
  });

  it('deletes a page and accepts an empty response', async () => {
    const { client, fetch } = setup(new Response(null, { status: 204 }));
    await expect(client.deletePage('p1')).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledWith(`${BASE}/pages/p1`, {
      method: 'DELETE',
    });
  });

  it('throws a ResponseError for an error response', async () => {
    const { client } = setup(
      jsonResponse(
        {
          error: { name: 'ConflictError', message: 'Page has changed' },
          request: { method: 'PUT', url: '/pages/p1/content' },
          response: { statusCode: 409 },
        },
        409,
      ),
    );
    const error = await client
      .savePageContent('p1', { baseRevisionId: 'r1', content: { type: 'doc' } })
      .catch(e => e);
    expect(error).toBeInstanceOf(ResponseError);
    expect(error.statusCode).toBe(409);
    expect(error.body.error.name).toBe('ConflictError');
  });

  it('builds asset URLs', async () => {
    const { client } = setup();
    await expect(client.getAssetUrl('a1')).resolves.toBe(`${BASE}/assets/a1`);
  });
});
