import { mockServices } from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { UbiquitiService } from '@beverts312/backstage-plugin-ubiquiti-node';
import { KasaDeviceFinder, parseProtected } from './KasaDeviceFinder';

const entity = (
  name: string,
  mac?: string,
  annotations: Record<string, string> = {},
) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name,
    annotations: {
      'kasa.beverts312.io/device': 'true',
      ...(mac && { 'ubiquiti.beverts312.io/client-mac': mac }),
      ...annotations,
    },
  },
  spec: { type: 'plug', owner: 'group:default/home' },
});

const PROTECTED = 'kasa.beverts312.io/protected';

describe('KasaDeviceFinder', () => {
  const logger = mockServices.logger.mock();
  const ubiquiti = {
    listConsoles: jest.fn(),
    listSites: jest.fn(),
    listDevices: jest.fn(),
    listClients: jest.fn(),
  } satisfies UbiquitiService;

  beforeEach(() => {
    jest.clearAllMocks();
    ubiquiti.listConsoles.mockReturnValue([{ name: 'home' }, { name: 'shed' }]);
    ubiquiti.listSites.mockImplementation(async console => [
      { console, site: 'default', name: 'x' },
    ]);
    ubiquiti.listClients.mockImplementation(async ({ console }) =>
      console === 'home'
        ? [
            { macAddress: '00:00:5e:00:53:31', ipAddress: '192.0.2.31' },
            { macAddress: '00:00:5e:00:53:33' },
            { ipAddress: '192.0.2.99' },
          ]
        : [{ macAddress: '00:00:5e:00:53:32', ipAddress: '192.0.2.32' }],
    );
  });

  const create = (entities: any[]) =>
    new KasaDeviceFinder({
      auth: mockServices.auth(),
      catalog: catalogServiceMock({ entities }),
      logger,
      ubiquiti,
    });

  it('finds devices in the catalog, and their addresses in UniFi', async () => {
    const titled = entity('a', '00-00-5E-00-53-31');
    const finder = create([
      { ...titled, metadata: { ...titled.metadata, title: 'Lamp' } },
      entity('b', '00:00:5e:00:53:32', { [PROTECTED]: '1, 3' }),
      entity('c', '00:00:5e:00:53:33', { [PROTECTED]: 'true' }),
      entity('d', '00:00:5e:00:53:34', {
        'kasa.beverts312.io/device': 'false',
      }),
    ]);
    expect(await finder.find()).toEqual([
      {
        entityRef: 'resource:default/a',
        name: 'Lamp',
        macAddress: '00:00:5e:00:53:31',
        host: '192.0.2.31',
        protected: false,
      },
      {
        entityRef: 'resource:default/b',
        name: 'b',
        macAddress: '00:00:5e:00:53:32',
        host: '192.0.2.32',
        protected: [1, 3],
      },
      {
        entityRef: 'resource:default/c',
        name: 'c',
        macAddress: '00:00:5e:00:53:33',
        host: undefined,
        protected: true,
      },
    ]);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('goes on without a console that fails', async () => {
    ubiquiti.listSites.mockImplementation(async console => {
      if (console === 'home') throw new Error('it is off');
      return [{ console, site: 'default', name: 'x' }];
    });
    const finder = create([
      entity('a', '00:00:5e:00:53:31'),
      entity('b', '00:00:5e:00:53:32'),
    ]);
    expect((await finder.find()).map(({ host }) => host)).toEqual([
      undefined,
      '192.0.2.32',
    ]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("'home': it is off"),
    );
  });

  it('leaves out one without a MAC address, and says so once', async () => {
    const finder = create([entity('a'), entity('b', 'x')]);
    expect(await finder.find()).toEqual([]);
    await finder.find();
    expect(logger.warn).toHaveBeenCalledTimes(2);
    expect(ubiquiti.listSites).not.toHaveBeenCalled();
  });

  it('protects a device that any of its entities does', async () => {
    const finder = create([
      entity('b', '00:00:5e:00:53:31', { [PROTECTED]: '2' }),
      entity('a', '00:00:5e:00:53:31'),
    ]);
    expect(await finder.find()).toEqual([
      expect.objectContaining({
        entityRef: 'resource:default/a',
        protected: true,
      }),
    ]);
  });

  it('protects one whose annotation is not valid', async () => {
    const finder = create([
      entity('a', '00:00:5e:00:53:31', { [PROTECTED]: 'yes' }),
    ]);
    expect(await finder.find()).toEqual([
      expect.objectContaining({ protected: true }),
    ]);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("'yes'"));
  });
});

it.each([
  [undefined, false],
  ['false', false],
  ['true', true],
  ['2', [2]],
  ['', undefined],
  ['0', undefined],
  ['1,', undefined],
  ['True', undefined],
])('parseProtected reads %j', (value, expected) => {
  expect(parseProtected(value)).toEqual(expected);
});
