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
  return { client, fetch, urls: () => fetch.mock.calls.map(([url]) => url) };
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
    const ref = { workflowId: 'a/b c', runId: '1' };
    await client.getWorkflowRun('default', ref);
    await client.getWorkflowRunPayloads('default', ref);
    const base = 'http://test/api/temporal/namespaces';
    expect(urls().slice(0, 3)).toEqual([
      base,
      `${base}/a%2Fb`,
      `${base}/default/workflows`,
    ]);
    expect(urls().slice(4)).toEqual([
      `${base}/default/workflows/a%2Fb%20c/runs/1`,
      `${base}/default/workflows/a%2Fb%20c/runs/1/payloads`,
    ]);
    const { searchParams } = new URL(urls()[3]);
    expect([...searchParams]).toEqual([
      ['status', 'running'],
      ['status', 'failed'],
      ['workflowId', 'a b+c&d'],
      ['cursor', 'x'],
    ]);
  });

  it('reads and controls schedules', async () => {
    const { client, urls, fetch } = setup(200, {});
    await client.listSchedules('default', { cursor: 'x' });
    await client.getSchedule('default', 'a/b');
    await client.getSchedulePayloads('default', 'a/b');
    // These have no body.
    fetch.mockImplementation(async () => new Response(null, { status: 204 }));
    await client.pauseSchedule('default', 'a/b', 'Why');
    await client.unpauseSchedule('default', 'a/b');
    await client.triggerSchedule('default', 'a/b');
    const base = 'http://test/api/temporal/namespaces/default/schedules';
    expect(urls()).toEqual([
      `${base}?cursor=x`,
      `${base}/a%2Fb`,
      `${base}/a%2Fb/payloads`,
      `${base}/a%2Fb/pause`,
      `${base}/a%2Fb/unpause`,
      `${base}/a%2Fb/trigger`,
    ]);
    expect(fetch.mock.calls.slice(3).map(([, init]) => init?.body)).toEqual([
      '{"note":"Why"}',
      '{}',
      undefined,
    ]);
  });

  it("throws the backend's errors", async () => {
    const { client } = setup(503, {
      error: { name: 'ServiceUnavailableError', message: 'offline' },
      response: { statusCode: 503 },
    });
    await expect(client.triggerSchedule('a', 'b')).rejects.toThrow();
    await expect(client.listNamespaces()).rejects.toMatchObject({
      statusCode: 503,
      cause: { message: 'offline' },
    });
  });
});
