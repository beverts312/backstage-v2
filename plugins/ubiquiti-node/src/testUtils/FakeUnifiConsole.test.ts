import { ConfigReader } from '@backstage/config';
import { mockServices } from '@backstage/backend-test-utils';
import { createUbiquitiService } from '../createUbiquitiService';
import { FakeUnifiConsole, FakeUnifiConsoleOptions } from './FakeUnifiConsole';
import { FAKE_UNIFI } from './fixtures';

const HOME = { console: 'home', site: 'default' };

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0)) await fn();
});

/** The service the plugins use, reading a fake console. */
async function setup(
  options: FakeUnifiConsoleOptions & { apiKey?: string } = {},
) {
  const fake = new FakeUnifiConsole(options);
  const server = await fake.listen();
  const service = createUbiquitiService({
    config: new ConfigReader({
      ubiquiti: {
        consoles: [
          {
            name: 'home',
            host: server.url,
            apiKey: options.apiKey ?? FAKE_UNIFI.apiKey,
          },
        ],
      },
    }),
    logger: mockServices.logger.mock(),
    cacheMs: 0,
  });
  cleanup.push(
    () => service.stop(),
    () => server.close(),
  );
  return { fake, server, service };
}

describe('FakeUnifiConsole', () => {
  it('has two sites, with a router, a switch and two access points', async () => {
    const { service } = await setup();
    const sites = await service.listSites('home');
    expect(sites.map(({ site, name }) => [site, name])).toEqual([
      ['default', 'Home'],
      ['cabin01', 'Cabin'],
    ]);
    const devices = await service.listDevices(HOME);
    expect(devices.map(({ id, type, state }) => [id, type, state])).toEqual([
      [FAKE_UNIFI.router, 'router', 'ONLINE'],
      [FAKE_UNIFI.switch, 'switch', 'ONLINE'],
      [FAKE_UNIFI.livingRoomAccessPoint, 'access-point', 'ONLINE'],
      [FAKE_UNIFI.gardenAccessPoint, 'access-point', 'OFFLINE'],
    ]);
  });

  it('has wired, wireless and VPN clients, one with a randomized MAC address', async () => {
    const { service } = await setup();
    const clients = await service.listClients(HOME);
    expect(
      clients.map(({ id, type, macAddress }) => [id, type, macAddress]),
    ).toEqual([
      [FAKE_UNIFI.hueBridge, 'wired', 'ec:b5:fa:00:00:01'],
      [FAKE_UNIFI.mediaPlayer, 'wired', '00:00:5e:00:53:12'],
      [FAKE_UNIFI.doorbell, 'wireless', '00:00:5e:00:53:13'],
      [FAKE_UNIFI.phone, 'wireless', '02:00:5e:00:53:14'],
      [FAKE_UNIFI.vpnLaptop, 'vpn', undefined],
    ]);
  });

  it('splits lists in pages', async () => {
    const { fake, service } = await setup({ maxPageSize: 2 });
    expect(await service.listClients(HOME)).toHaveLength(5);
    expect(
      fake.requests.filter(path => path.endsWith('/clients')),
    ).toHaveLength(3);
  });

  it('refuses a wrong API key', async () => {
    const { service } = await setup({ apiKey: 'wrong' });
    await expect(service.listSites('home')).rejects.toThrow(
      /refused the API key/,
    );
  });

  it('can answer that it gets too many requests', async () => {
    const { fake, service } = await setup();
    await service.listSites('home');
    fake.refuseRequests(2);
    expect(await service.listSites('home')).toHaveLength(2);
    fake.refuseRequests(10);
    await expect(service.listSites('home')).rejects.toThrow(
      /too many requests/,
    );
  });

  it('refuses to be changed over the API', async () => {
    const { server } = await setup();
    const response = await fetch(
      `${server.url}/proxy/network/integration/v1/sites`,
      { method: 'POST', headers: { 'x-api-key': FAKE_UNIFI.apiKey } },
    );
    expect(response.status).toBe(405);
  });

  it('can be changed from a test', async () => {
    const { fake, service } = await setup();
    fake.renameSite(FAKE_UNIFI.home, 'House');
    fake.updateDevice(FAKE_UNIFI.switch, { state: 'OFFLINE' });
    fake.removeDevice(FAKE_UNIFI.router);
    fake.disconnectClient(FAKE_UNIFI.phone);
    fake.connectClient(FAKE_UNIFI.cabin, {
      id: 'new',
      type: 'WIRED',
      name: 'Heater',
      connectedAt: '2026-01-01T00:00:00Z',
      access: { type: 'DEFAULT' },
    });

    expect((await service.listSites('home'))[0].name).toBe('House');
    expect((await service.listDevices(HOME))[0]).toMatchObject({
      id: FAKE_UNIFI.switch,
      state: 'OFFLINE',
    });
    expect(await service.listClients(HOME)).toHaveLength(4);
    expect(
      await service.listClients({ console: 'home', site: 'cabin01' }),
    ).toMatchObject([{ name: 'Heater' }]);
    // Each fake has its own copy.
    const other = await setup();
    expect((await other.service.listSites('home'))[0].name).toBe('Home');
  });
});
