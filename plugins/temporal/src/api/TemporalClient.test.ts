import { TemporalClient } from './TemporalClient';

function setup(status: number, body: object) {
  const fetch = jest.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  const client = new TemporalClient({
    discoveryApi: { getBaseUrl: async () => 'http://test/api/temporal' },
    fetchApi: { fetch } as any,
  });
  return { client, urls: () => fetch.mock.calls.map(([url]) => url) };
}

describe('TemporalClient', () => {
  it('asks the backend', async () => {
    const { client, urls } = setup(200, { items: [] });
    expect(await client.listNamespaces()).toEqual({ items: [] });
    await client.getNamespace('a/b');
    await client.listWorkflowRuns('default');
    await client.listWorkflowRuns('default', {
      status: ['running', 'failed'],
      workflowId: 'a b+c&d',
      cursor: 'x',
    });
    const base = 'http://test/api/temporal/namespaces';
    expect(urls().slice(0, 3)).toEqual([
      base,
      `${base}/a%2Fb`,
      `${base}/default/workflows`,
    ]);
    const { searchParams } = new URL(urls()[3]);
    expect([...searchParams]).toEqual([
      ['status', 'running'],
      ['status', 'failed'],
      ['workflowId', 'a b+c&d'],
      ['cursor', 'x'],
    ]);
  });

  it("throws the backend's errors", async () => {
    const { client } = setup(503, {
      error: { name: 'ServiceUnavailableError', message: 'offline' },
      response: { statusCode: 503 },
    });
    await expect(client.listNamespaces()).rejects.toMatchObject({
      statusCode: 503,
      cause: { message: 'offline' },
    });
  });
});
