import { ConfigReader } from '@backstage/config';
import {
  mockServices,
  ServiceFactoryTester,
} from '@backstage/backend-test-utils';
import { API_KEY, Handler, pageOf, TestServer } from './__testUtils__/server';
import { createUbiquitiService } from './createUbiquitiService';
import { ubiquitiServiceRef } from './serviceRef';

const HOME = { console: 'home', site: 'default' };

const sites = [
  { id: 'uuid-1', internalReference: 'default', name: 'Home' },
  { id: 'uuid-2', internalReference: 'x7ab', name: 'Cabin' },
];
const device = (id: string, features: string[], more: object = {}) => ({
  id,
  name: `Device ${id}`,
  model: 'M',
  macAddress: '00:00:5E:00:53:01',
  ipAddress: '192.0.2.1',
  state: 'ONLINE',
  features,
  interfaces: ['ports'],
  ...more,
});
const lists: Record<string, object[]> = {
  '/sites': sites,
  '/sites/uuid-1/devices': [
    device('d1', ['switching', 'gateway'], { firmwareVersion: '4.1' }),
    device('d2', ['accessPoint', 'switching']),
    device('d3', ['switching'], { state: 'OFFLINE' }),
    device('d4', ['toaster']),
  ],
  '/sites/uuid-1/clients': [
    {
      id: 'c1',
      name: 'TV',
      type: 'WIRED',
      macAddress: '00:00:5E:00:53:0A',
      ipAddress: '192.0.2.20',
      connectedAt: '2026-01-01T00:00:00Z',
      uplinkDeviceId: 'd3',
      access: { type: 'DEFAULT' },
    },
    { id: 'c2', name: 'Laptop', type: 'VPN', access: { type: 'DEFAULT' } },
    { id: 'c3', name: 'New', type: 'SATELLITE', access: { type: 'DEFAULT' } },
  ],
  '/sites/uuid-2/clients': [],
};

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0)) await fn();
});

async function setup(options: { cacheMs?: number; version?: string } = {}) {
  let override: Handler | undefined;
  const server = await TestServer.start((url, request) => {
    if (override) return override(url, request);
    return url.pathname === '/info'
      ? { body: { applicationVersion: options.version ?? '10.3.58' } }
      : pageOf(lists[url.pathname], url);
  });
  const logger = mockServices.logger.mock();
  const service = createUbiquitiService({
    config: new ConfigReader({
      ubiquiti: {
        consoles: [{ name: 'home', host: server.url, apiKey: API_KEY }],
      },
    }),
    logger,
    cacheMs: options.cacheMs,
  });
  cleanup.push(
    () => service.stop(),
    () => server.close(),
  );
  return {
    server,
    service,
    logger,
    count: (path: string) =>
      server.requests.filter(r => r.split('?')[0] === path).length,
    answerWith: (handler?: Handler) => {
      override = handler;
    },
  };
}

const until = async (check: () => void) => {
  for (let i = 0; ; i++) {
    try {
      check();
      return;
    } catch (error) {
      if (i > 100) throw error;
      await new Promise(done => setTimeout(done, 10));
    }
  }
};

describe('createUbiquitiService', () => {
  it('lists consoles and sites', async () => {
    const { service } = await setup();
    expect(service.listConsoles()).toEqual([{ name: 'home' }]);
    expect(await service.listSites('home')).toEqual([
      { console: 'home', site: 'default', name: 'Home' },
      { console: 'home', site: 'x7ab', name: 'Cabin' },
    ]);
  });

  it('lists devices, and leaves out and logs other kinds once', async () => {
    const { service, logger } = await setup({ cacheMs: 0 });
    const devices = await service.listDevices(HOME);
    await service.listDevices(HOME);
    expect(devices.map(({ id, type }) => [id, type])).toEqual([
      ['d1', 'router'],
      ['d2', 'access-point'],
      ['d3', 'switch'],
    ]);
    expect(devices[0]).toEqual({
      ...HOME,
      id: 'd1',
      type: 'router',
      name: 'Device d1',
      model: 'M',
      macAddress: '00:00:5e:00:53:01',
      ipAddress: '192.0.2.1',
      state: 'ONLINE',
      firmwareVersion: '4.1',
    });
    expect(
      logger.info.mock.calls.filter(([text]) => text.includes('Device d4')),
    ).toHaveLength(1);
  });

  it('lists connected clients, also those with no MAC address', async () => {
    const { service } = await setup();
    expect(await service.listClients(HOME)).toEqual([
      {
        ...HOME,
        id: 'c1',
        name: 'TV',
        type: 'wired',
        macAddress: '00:00:5e:00:53:0a',
        ipAddress: '192.0.2.20',
        connectedAt: '2026-01-01T00:00:00Z',
        uplinkDeviceId: 'd3',
      },
      { ...HOME, id: 'c2', name: 'Laptop', type: 'vpn' },
      { ...HOME, id: 'c3', name: 'New', type: 'other' },
    ]);
    expect(await service.listClients({ ...HOME, site: 'x7ab' })).toEqual([]);
  });

  it('shares one request between everyone who asks', async () => {
    const { service, count } = await setup();
    await Promise.all([1, 2, 3].map(() => service.listClients(HOME)));
    await service.listClients(HOME);
    expect(count('/sites')).toBe(1);
    expect(count('/sites/uuid-1/clients')).toBe(1);
  });

  it('asks again later, and does not keep failures', async () => {
    const { service, count, answerWith } = await setup({ cacheMs: 30 });
    answerWith(() => ({ status: 500 }));
    await expect(service.listClients(HOME)).rejects.toThrow(/status 500/);
    answerWith();
    expect(await service.listClients(HOME)).toHaveLength(3);
    await new Promise(done => setTimeout(done, 60));
    await service.listClients(HOME);
    expect(count('/sites/uuid-1/clients')).toBe(2);
  });

  it('does not know other consoles and sites', async () => {
    const { service } = await setup();
    await expect(service.listSites('work')).rejects.toMatchObject({
      name: 'NotFoundError',
    });
    await expect(
      service.listDevices({ console: 'home', site: 'nope' }),
    ).rejects.toMatchObject({ name: 'NotFoundError' });
  });

  it.each(['9.0.114', '8.6.9'])('says that %s is too old', async version => {
    const { logger } = await setup({ version });
    await until(() =>
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringMatching(/too old. Update it to 9.1 or later/),
      ),
    );
  });

  it.each(['9.1.120', '10.0.162', '11.1.65'])('accepts %s', async version => {
    const { logger } = await setup({ version });
    await until(() =>
      expect(logger.info).toHaveBeenCalledWith(
        expect.stringContaining(version),
      ),
    );
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('starts when a console is offline, and never logs the API key', async () => {
    const logger = mockServices.logger.mock();
    const service = createUbiquitiService({
      config: new ConfigReader({
        ubiquiti: {
          consoles: [
            { name: 'home', host: 'http://127.0.0.1:1', apiKey: API_KEY },
          ],
        },
      }),
      logger,
    });
    cleanup.push(() => service.stop());
    await until(() => expect(logger.warn).toHaveBeenCalled());
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain(API_KEY);
  });
});

describe('ubiquitiServiceRef', () => {
  it('does nothing without config', async () => {
    const factory = await (ubiquitiServiceRef as any).__defaultFactory(
      ubiquitiServiceRef,
    );
    const service = await ServiceFactoryTester.from(factory, {
      dependencies: [mockServices.rootConfig.factory({ data: {} })],
    }).getSubject();
    expect((service as any).listConsoles()).toEqual([]);
  });
});
