import { Entity } from '@backstage/catalog-model';
import {
  mockApis,
  renderInTestApp,
  renderTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  catalogApiRef,
  EntityProvider,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  DeviceItem,
  DeviceProviderInfo,
  DeviceSpec,
} from '@beverts312/backstage-plugin-smart-home-common';
import { smartHomeApiRef } from '@beverts312/backstage-plugin-smart-home-react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { DeviceControlsCard } from './components/DeviceControlsCard';
import { DeviceItemControls } from './components/DeviceItemControls';
import { ReadOnlyNote } from './components/ReadOnlyNote';
import { toListing } from './listing';
import { isDeviceItem } from './planItem';
import { smartHomePlugin } from './plugin';

const observedAt = '2026-01-02T03:04:05.000Z';

const entity = (name: string, title: string, spec: object): Entity => ({
  apiVersion: 'smart-home.beverts312.io/v1alpha1',
  kind: 'Device',
  metadata: { name, title, namespace: 'default' },
  spec: {
    type: 'light',
    owner: 'group:default/home',
    provider: 'acme',
    deviceId: name,
    vendor: 'Acme',
    capabilities: ['light'],
    ...spec,
  },
});
// The frontend has no code for this vendor.
const ALL = entity('all', 'Everything', {
  type: 'accessory',
  capabilities: ['light', 'switch', 'thermostat', 'sensor', 'camera'],
  measures: ['humidity'],
});
const LAMP = entity('lamp', 'Lamp', {});
const LOST = entity('lost', 'Lost', {
  type: 'plug',
  provider: 'other',
  vendor: 'Other',
  capabilities: ['switch'],
});
const OFFICE: Entity = {
  apiVersion: 'places.beverts312.io/v1alpha1',
  kind: 'Place',
  metadata: { name: 'office', title: 'Office' },
  spec: { type: 'room' },
  relations: [{ type: 'hasPart', targetRef: 'device:default/lamp' }],
};

const ITEMS: Record<string, DeviceItem> = {
  'device:default/all': {
    entityRef: 'device:default/all',
    capabilities: {
      light: { brightness: false, color: false },
      switch: {},
      thermostat: {
        scale: 'celsius',
        modes: ['heat', 'off'],
        eco: false,
        limits: { minCelsius: 10, maxCelsius: 30 },
      },
      sensor: { measures: ['humidity'] },
      camera: { live: false },
    },
    state: {
      reachable: true,
      light: { on: false },
      switch: { on: false, protected: false },
      thermostat: { mode: 'off' },
      sensor: { humidity: { value: 41, observedAt } },
      camera: { lastEvent: { kind: 'motion', at: observedAt } },
    },
  },
  'device:default/lamp': {
    entityRef: 'device:default/lamp',
    capabilities: { light: { brightness: false, color: false } },
    state: { reachable: true, light: { on: true } },
  },
  'device:default/lost': {
    entityRef: 'device:default/lost',
    problem: { reason: 'unavailable', message: 'Other gave no state' },
  },
};

function createApis(
  options: {
    catalogApi?: object;
    denied?: string[];
    entities?: Entity[];
    providers?: DeviceProviderInfo[];
  } = {},
) {
  const { denied = [], entities = [ALL, LAMP, LOST, OFFICE] } = options;
  const api = {
    getDevice: jest.fn(async (ref: string) => {
      const item = ITEMS[ref];
      if (!item.state) {
        throw new Error(item.problem!.message);
      }
      return item;
    }),
    getDevices: jest.fn(async (refs: string[]) => {
      if (refs.includes('device:default/lost')) {
        throw new Error('Other is slow');
      }
      return refs.map(ref => ITEMS[ref]);
    }),
    listProviders: jest.fn(async () => options.providers ?? []),
  };
  return {
    api,
    apis: [
      [smartHomeApiRef, api as any],
      [
        catalogApiRef,
        (options.catalogApi as any) ?? catalogApiMock({ entities }),
      ],
      mockApis.permission({
        authorize: ({ permission }) =>
          denied.includes(permission.name)
            ? AuthorizeResult.DENY
            : AuthorizeResult.ALLOW,
      }),
    ] as const,
  };
}

function renderPage(
  path = '/smart-home',
  options: Parameters<typeof createApis>[0] = {},
) {
  const { api, apis } = createApis(options);
  renderTestApp({
    features: [smartHomePlugin],
    apis: apis as any,
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
    initialRouteEntries: [path],
  });
  return api;
}

const NAMES = ['Everything', 'Lamp', 'Lost'];
const tiles = (element: HTMLElement = document.body) =>
  within(element)
    .queryAllByRole('group')
    .map(group => group.getAttribute('aria-label')!)
    .filter(name => NAMES.includes(name));
const groups = () =>
  screen
    .queryAllByRole('region')
    // The app has one for notifications.
    .filter(region => within(region).queryByRole('heading', { level: 2 }))
    .map(region => [
      within(region).getByRole('heading', { level: 2 }).textContent,
      ...tiles(region),
    ]);
const findTile = (name: string) => screen.findByRole('group', { name });

/** One part for each capability. */
async function expectEveryCapability(element: HTMLElement) {
  for (const name of ['Light', 'Switch', 'Thermostat', 'Readings', 'Camera']) {
    expect(
      await within(element).findByRole('group', { name }),
    ).toBeInTheDocument();
  }
  expect(within(element).getByText('41%')).toBeInTheDocument();
}

describe('the page', () => {
  it('has the devices of every vendor, by room, also without a state', async () => {
    renderPage();
    await expectEveryCapability(await findTile('Everything'));
    expect(groups()).toEqual([
      ['Office', 'Lamp'],
      ['No room', 'Everything', 'Lost'],
    ]);
    expect(
      await within(await findTile('Lost')).findByText('Other gave no state'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Lamp' })).toHaveAttribute(
      'href',
      '/catalog/default/device/lamp',
    );
    await userEvent.click(screen.getByRole('radio', { name: 'Vendor' }));
    expect(groups()).toEqual([
      ['Acme', 'Everything', 'Lamp'],
      ['Other', 'Lost'],
    ]);
  });

  it('asks for each provider by itself', async () => {
    const api = renderPage();
    await findTile('Lamp');
    await waitFor(() =>
      expect(api.getDevices.mock.calls).toEqual([
        [['device:default/all', 'device:default/lamp']],
        [['device:default/lost']],
      ]),
    );
    expect(api.getDevice).toHaveBeenCalledWith('device:default/lamp', {
      provider: 'acme',
    });
  });

  it('gets the grouping and filters from the URL', async () => {
    renderPage('/smart-home?groupBy=type&state=On&state=Unknown');
    await waitFor(() =>
      expect(groups()).toEqual([
        ['Light', 'Lamp'],
        ['Plug', 'Lost'],
      ]),
    );
    expect(screen.getByText('2 of 3 devices')).toBeInTheDocument();
    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Filter by name' }),
      'lamp',
    );
    expect(tiles()).toEqual(['Lamp']);
    await userEvent.click(
      screen.getByRole('button', { name: 'Clear filters' }),
    );
    expect(tiles()).toHaveLength(3);
  });

  it.each([
    ['Room', 'Office', ['Lamp']],
    ['Vendor', 'Other', ['Lost']],
    ['Type', 'Accessory', ['Everything']],
    ['State', 'On', ['Lamp']],
  ])('filters by %s', async (facet, value, expected) => {
    renderPage();
    await findTile('Lamp');
    await userEvent.click(
      await screen.findByRole('button', { name: new RegExp(`${facet}$`) }),
    );
    await userEvent.click(await screen.findByRole('option', { name: value }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(tiles()).toEqual(expected));
  });

  it('says what is wrong with providers', async () => {
    renderPage('/smart-home', {
      providers: [
        { id: 'acme', title: 'Acme', status: 'ok' },
        { id: 'other', title: 'Other', status: 'unavailable' },
        { id: 'third', title: 'Third', status: 'not-linked' },
      ],
    });
    expect(
      await screen.findByText('Other is not available'),
    ).toBeInTheDocument();
    expect(screen.getByText('Third has no linked account')).toBeInTheDocument();
    expect(screen.queryByText(/^Acme (is|has)/)).toBeNull();
  });

  it('works without places, and says why the catalog failed', async () => {
    renderPage('/smart-home', {
      catalogApi: {
        getEntities: async ({ filter }: any) => {
          if (filter.kind === 'Place') {
            throw new Error('no places');
          }
          return { items: [LAMP] };
        },
      },
    });
    expect(
      await screen.findByText('Could not load in which rooms the devices are'),
    ).toBeInTheDocument();
    expect(groups()).toEqual([['No room', 'Lamp']]);
  });

  it('says that there are none', async () => {
    renderPage('/smart-home', { entities: [] });
    expect(
      await screen.findByText(
        'There are no smart home devices in the catalog.',
      ),
    ).toBeInTheDocument();
  });

  it('says why there are no devices', async () => {
    renderPage('/smart-home', {
      catalogApi: {
        getEntities: async () => {
          throw new Error('no catalog');
        },
      },
    });
    expect(
      await screen.findByText('Could not load the devices'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull();
  });
});

const renderWith = (element: JSX.Element, options = {}) => {
  const { apis } = createApis(options);
  return renderInTestApp(
    <TestApiProvider apis={apis as any}>
      {/* Permissions are cached, so give each test its own cache. */}
      <SWRConfig value={{ provider: () => new Map() }}>{element}</SWRConfig>
    </TestApiProvider>,
  );
};

it('says once what the user can only see', async () => {
  const devices = toListing(
    [ALL, LAMP].map(each => ({
      entityRef: `device:default/${each.metadata.name}`,
      name: each.metadata.title!,
      spec: each.spec as unknown as DeviceSpec,
    })),
    new Map(),
    new Map(),
  );
  await renderWith(<ReadOnlyNote devices={devices} />, {
    denied: ['smart-home.light.control', 'smart-home.switch.control'],
  });
  expect(
    await screen.findByText(
      'You can see these, but not control them: lights, switches.',
    ),
  ).toBeInTheDocument();
});

describe('the entity card', () => {
  it('has everything a device can do', async () => {
    await renderWith(
      <EntityProvider entity={ALL}>
        <DeviceControlsCard />
      </EntityProvider>,
    );
    await expectEveryCapability(document.body);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it("says why an entity isn't valid", async () => {
    await renderWith(
      <EntityProvider entity={entity('bad', 'Bad', { type: 'boat' })}>
        <DeviceControlsCard />
      </EntityProvider>,
    );
    expect(screen.getByText("This device isn't valid")).toBeInTheDocument();
    expect(screen.getByText(/^spec\.type: /)).toBeInTheDocument();
  });
});

describe('the floor plan controls', () => {
  const item = { ref: 'device:default/all', title: 'Everything' };

  it('has everything a device can do', async () => {
    await renderWith(<DeviceItemControls item={item} />);
    await expectEveryCapability(document.body);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says why the entity could not be loaded', async () => {
    await renderWith(<DeviceItemControls item={item} />, {
      catalogApi: {
        getEntityByRef: async () => {
          throw new Error('no catalog');
        },
      },
    });
    expect(
      await screen.findByText('Could not load the device'),
    ).toBeInTheDocument();
  });

  it('is for all devices in the catalog, and nothing else', () => {
    expect(isDeviceItem(item)).toBe(true);
    expect(isDeviceItem({ ...item, isMissing: true })).toBe(false);
    expect(isDeviceItem({ ...item, ref: 'resource:default/all' })).toBe(false);
  });
});

it('has its extensions', () => {
  for (const id of [
    'api:smart-home',
    'page:smart-home',
    'entity-card:smart-home/controls',
    'item-controls:smart-home/controls',
  ]) {
    expect(() => smartHomePlugin.getExtension(id as any)).not.toThrow();
  }
});
