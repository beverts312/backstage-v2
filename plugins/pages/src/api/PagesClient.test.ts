import { File as NodeFile } from 'node:buffer';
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

  it('sends the labels filter as a comma-separated list', async () => {
    const { client, fetch } = setup(jsonResponse({ items: [] }));
    await client.listPages({
      labels: ['news', 'ops'],
      match: 'all',
      sort: 'published',
    });
    expect(fetch).toHaveBeenCalledWith(
      `${BASE}/pages?match=all&sort=published&labels=news%2Cops`,
      { method: 'GET' },
    );
  });

  it('lists the labels', async () => {
    const { client, fetch } = setup(jsonResponse({ items: [] }));
    await expect(client.listLabels()).resolves.toEqual({ items: [] });
    expect(fetch).toHaveBeenCalledWith(`${BASE}/labels`, { method: 'GET' });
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

  describe('uploadAsset', () => {
    const ASSET = { id: 'a1', filename: 'x.png' };

    /** A stand-in for XMLHttpRequest that the test finishes by hand. */
    class FakeXhr {
      static last: FakeXhr | undefined;
      method?: string;
      url?: string;
      headers: Record<string, string> = {};
      body?: FormData;
      status = 0;
      statusText = '';
      responseText = '';
      aborted = false;
      upload: { onprogress?: (event: Partial<ProgressEvent>) => void } = {};
      onload?: () => void;
      onerror?: () => void;
      onabort?: () => void;
      constructor() {
        FakeXhr.last = this;
      }
      open(method: string, url: string) {
        this.method = method;
        this.url = url;
      }
      setRequestHeader(name: string, value: string) {
        this.headers[name] = value;
      }
      getResponseHeader(name: string) {
        return name === 'Content-Type' ? 'application/json' : null;
      }
      send(body: FormData) {
        this.body = body;
      }
      abort() {
        this.aborted = true;
        this.onabort?.();
      }
      respond(status: number, body: unknown) {
        this.status = status;
        this.responseText = JSON.stringify(body);
        this.onload?.();
      }
    }

    const original = global.XMLHttpRequest;
    beforeEach(() => {
      FakeXhr.last = undefined;
      (global as any).XMLHttpRequest = FakeXhr;
    });
    afterEach(() => {
      global.XMLHttpRequest = original;
    });

    function xhrClient({ token }: { token?: string } = { token: 'secret' }) {
      return new PagesClient({
        discoveryApi: mockApis.discovery({ baseUrl: 'http://localhost:7007' }),
        fetchApi: { fetch: jest.fn() } as any,
        identityApi: { getCredentials: async () => ({ token }) },
      });
    }

    /** Waits for the client to send the request. */
    async function sent(): Promise<FakeXhr> {
      for (let i = 0; i < 10 && !FakeXhr.last?.body; i++) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      return FakeXhr.last!;
    }

    // jsdom's File is not a Blob to the FormData (undici) the test environment
    // uses, so build the file from Node's own File class.
    const file = () =>
      new NodeFile(['png'], 'x.png', { type: 'image/png' }) as unknown as File;

    it('sends the file with the user token and reports progress', async () => {
      const onProgress = jest.fn();
      const result = xhrClient().uploadAsset('p/1', file(), { onProgress });
      const xhr = await sent();

      expect(xhr.method).toBe('POST');
      expect(xhr.url).toBe(`${BASE}/pages/p%2F1/assets`);
      expect(xhr.headers).toEqual({ Authorization: 'Bearer secret' });
      expect((xhr.body!.get('file') as File).name).toBe('x.png');

      xhr.upload.onprogress!({ lengthComputable: true, loaded: 1, total: 4 });
      xhr.upload.onprogress!({ lengthComputable: false, loaded: 2, total: 0 });
      xhr.respond(201, ASSET);
      await expect(result).resolves.toEqual(ASSET);
      expect(onProgress.mock.calls).toEqual([[0.25], [1]]);
    });

    it('sends no Authorization header without a token', async () => {
      const result = xhrClient({}).uploadAsset('p1', file());
      const xhr = await sent();
      expect(xhr.headers).toEqual({});
      xhr.respond(201, ASSET);
      await result;
    });

    it('throws a ResponseError for an error response', async () => {
      const result = xhrClient().uploadAsset('p1', file());
      (await sent()).respond(400, {
        error: { name: 'InputError', message: 'Too big' },
        request: { method: 'POST', url: '/pages/p1/assets' },
        response: { statusCode: 400 },
      });
      const error = await result.catch(e => e);
      expect(error).toBeInstanceOf(ResponseError);
      expect(error.body.error.message).toBe('Too big');
    });

    it('fails on network errors', async () => {
      const result = xhrClient().uploadAsset('p1', file());
      (await sent()).onerror!();
      await expect(result).rejects.toThrow('Could not upload x.png');
    });

    it('can be cancelled', async () => {
      const controller = new AbortController();
      const result = xhrClient().uploadAsset('p1', file(), {
        signal: controller.signal,
      });
      const settled = result.catch(e => e);
      const xhr = await sent();
      controller.abort();
      expect(xhr.aborted).toBe(true);
      await expect(settled).resolves.toMatchObject({ name: 'AbortError' });

      controller.abort();
      await expect(
        xhrClient().uploadAsset('p1', file(), { signal: controller.signal }),
      ).rejects.toMatchObject({ name: 'AbortError' });
    });

    it('uses fetch without an identity API', async () => {
      const { client, fetch } = setup(jsonResponse(ASSET, 201));
      const onProgress = jest.fn();
      await expect(
        client.uploadAsset('p1', file(), { onProgress }),
      ).resolves.toEqual(ASSET);
      expect(fetch).toHaveBeenCalledWith(`${BASE}/pages/p1/assets`, {
        method: 'POST',
        body: expect.any(FormData),
        signal: undefined,
      });
      expect(onProgress).toHaveBeenCalledWith(1);
    });
  });

  describe('issueAssetCookie', () => {
    it('asks the backend for the user cookie', async () => {
      const { client, fetch } = setup(
        jsonResponse({ expiresAt: '2026-12-11T12:00:00.000Z' }),
      );
      await expect(client.issueAssetCookie()).resolves.toEqual({
        expiresAt: '2026-12-11T12:00:00.000Z',
      });
      expect(fetch).toHaveBeenCalledWith(`${BASE}/.backstage/auth/v1/cookie`, {
        credentials: 'include',
      });
    });

    it('needs no cookie when the backend issues none', async () => {
      const { client } = setup(new Response('', { status: 404 }));
      const { expiresAt } = await client.issueAssetCookie();
      expect(Date.parse(expiresAt)).toBeGreaterThan(
        Date.now() + 300 * 24 * 60 * 60 * 1000,
      );
    });

    it('throws for other errors', async () => {
      const { client } = setup(jsonResponse({}, 500));
      await expect(client.issueAssetCookie()).rejects.toBeInstanceOf(
        ResponseError,
      );
    });
  });
});
