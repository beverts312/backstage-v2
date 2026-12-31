import { MAX_DEVICES_PER_REQUEST } from '@beverts312/backstage-plugin-smart-home-common';
import { SmartHomeClient } from './SmartHomeClient';

describe('SmartHomeClient', () => {
  function create(answer: (body: any) => unknown, status = 200) {
    const fetch = jest.fn(async (_url: any, init?: RequestInit) => {
      const body = init?.body && JSON.parse(init.body as string);
      return new Response(
        status === 204 ? null : JSON.stringify(answer(body)),
        { status, headers: { 'Content-Type': 'application/json' } },
      );
    });
    const client = new SmartHomeClient({
      discoveryApi: { getBaseUrl: async () => 'http://x/api/smart-home' },
      fetchApi: { fetch: fetch as any },
    });
    const calls = () =>
      fetch.mock.calls.map(([url, init]) => [
        init?.method,
        String(url).replace('http://x/api/smart-home', ''),
        init?.body && JSON.parse(init.body as string),
      ]);
    return { calls, client };
  }
  const ref = 'device:home/lamp';

  it('gets and changes a device by its ref', async () => {
    const { calls, client } = create(() => ({ entityRef: ref }));
    const change = { light: { on: true } };
    expect(await client.getDevice(ref)).toEqual({ entityRef: ref });
    await client.changeDevice(ref, change);
    await client.getSnapshot(ref);
    await client.startLive(ref, { offer: 'o' });
    expect(calls()).toEqual([
      ['GET', '/devices/home/lamp', undefined],
      ['PATCH', '/devices/home/lamp', change],
      ['GET', '/devices/home/lamp/snapshot', undefined],
      ['POST', '/devices/home/lamp/live', { offer: 'o' }],
    ]);
  });

  it('asks for many in parts, and keeps their order', async () => {
    const { calls, client } = create(({ entityRefs }) => ({
      items: entityRefs.map((entityRef: string) => ({ entityRef })),
    }));
    const refs = Array.from(
      { length: MAX_DEVICES_PER_REQUEST + 1 },
      (_, i) => `device:default/${i}`,
    );
    const items = await client.getDevices(refs);
    expect(items.map(({ entityRef }) => entityRef)).toEqual(refs);
    expect(calls()).toHaveLength(2);
    expect(await client.getDevices([])).toEqual([]);
    expect(calls()).toHaveLength(2);
    await client.getDevices(['device:default/a'], { capabilities: ['sensor'] });
    expect(calls()[2]).toEqual([
      'POST',
      '/devices/by-refs',
      { entityRefs: ['device:default/a'], capabilities: ['sensor'] },
    ]);
  });

  it('asks for devices of one provider together', async () => {
    const { calls, client } = create(({ entityRefs }) => ({
      items: entityRefs.map((entityRef: string) => ({
        entityRef,
        ...(entityRef.endsWith('gone')
          ? { problem: { reason: 'unknown-device', message: 'No such one' } }
          : { state: { reachable: true } }),
      })),
    }));
    const get = (name: string, provider: string) =>
      client.getDevice(`device:default/${name}`, { provider });
    const results = await Promise.allSettled([
      get('a', 'hue'),
      get('gone', 'hue'),
      get('b', 'nest'),
      get('a', 'hue'),
    ]);
    expect(calls().map(([, , body]) => body.entityRefs)).toEqual([
      ['device:default/a', 'device:default/gone'],
      ['device:default/b'],
    ]);
    expect(results.map(({ status }) => status)).toEqual([
      'fulfilled',
      'rejected',
      'fulfilled',
      'fulfilled',
    ]);
    expect(results[1]).toMatchObject({
      reason: { statusCode: 404, cause: { message: 'No such one' } },
    });
    await get('a', 'hue');
    expect(calls()).toHaveLength(3);
  });

  it('lists providers, and ends live video', async () => {
    const list = create(() => ({ items: [{ id: 'hue' }] }));
    expect(await list.client.listProviders()).toEqual([{ id: 'hue' }]);
    const live = create(() => undefined, 204);
    await live.client.endLive('a');
    expect(live.calls()).toEqual([['DELETE', '/live/a', undefined]]);
  });

  it("fails with the backend's message", async () => {
    const { client } = create(
      () => ({
        error: { name: 'E', message: 'Too hot' },
        response: { statusCode: 400 },
      }),
      400,
    );
    const error = { cause: { message: 'Too hot' }, statusCode: 400 };
    await expect(client.getDevice(ref)).rejects.toMatchObject(error);
    await expect(client.endLive('a')).rejects.toMatchObject(error);
  });
});
