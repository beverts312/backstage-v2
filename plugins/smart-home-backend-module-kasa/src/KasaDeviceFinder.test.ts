import { mockServices } from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { UbiquitiService } from '@beverts312/backstage-plugin-ubiquiti-node';
import { KasaDeviceFinder } from './KasaDeviceFinder';

const entity = (
  name: string,
  deviceId: string,
  spec: object = {},
  metadata: object = {},
) => ({
  apiVersion: 'smart-home.beverts312.io/v1alpha1',
  kind: 'Device',
  metadata: { name, ...metadata },
  spec: {
    type: 'plug',
    owner: 'group:default/home',
    provider: 'kasa',
    deviceId,
    capabilities: ['switch'],
    ...spec,
  },
});

const [A, B, C] = ['31', '32', '33'].map(id => `00:00:5e:00:53:${id}`);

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
    const finder = create([
      entity('a', A, {}, { title: 'Lamp' }),
      entity('b', B, { type: 'power-strip', protected: [1, 3] }),
      entity('c', C, {
        type: 'dimmer',
        capabilities: ['light'],
        protected: true,
      }),
      entity('d', '00:00:5e:00:53:34', { provider: 'hue' }),
    ]);
    expect(await finder.find()).toEqual([
      {
        deviceId: A,
        name: 'Lamp',
        type: 'plug',
        host: '192.0.2.31',
        protected: false,
      },
      {
        deviceId: B,
        name: 'b',
        type: 'power-strip',
        host: '192.0.2.32',
        protected: [1, 3],
      },
      {
        deviceId: C,
        name: 'c',
        type: 'dimmer',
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
    const finder = create([entity('a', A), entity('b', B)]);
    expect((await finder.find()).map(({ host }) => host)).toEqual([
      undefined,
      '192.0.2.32',
    ]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("'home': it is off"),
    );
  });

  it('leaves out one without a proper MAC address, and says so once', async () => {
    const finder = create([entity('a', 'x'), entity('b', '00-00-5E-00-53-31')]);
    expect(await finder.find()).toEqual([]);
    await finder.find();
    expect(logger.warn).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining(`write its spec.deviceId as '${A}'`),
    );
    expect(ubiquiti.listSites).not.toHaveBeenCalled();
  });

  describe('with several entities of the same device', () => {
    const OLD = {
      annotations: { 'kasa.beverts312.io/protected': 'false' },
    };
    it.each([
      ['one protects all of it', entity('b', A, { protected: true }), true],
      ['one protects an outlet', entity('b', A, { protected: [2] }), [1, 2]],
      ['one is not valid', entity('b', A, { protected: 'no' }), true],
      ['one has the old annotation', entity('b', A, {}, OLD), true],
      [
        'one writes the address in another way',
        entity('b', A.toUpperCase(), { protected: true }),
        true,
      ],
      ['no other protects more', entity('b', A), [1]],
    ])(
      'protects what any of them does, when %s',
      async (_, other, expected) => {
        const finder = create([other, entity('a', A, { protected: [1] })]);
        expect(await finder.find()).toEqual([
          expect.objectContaining({ name: 'a', protected: expected }),
        ]);
      },
    );
  });
});
