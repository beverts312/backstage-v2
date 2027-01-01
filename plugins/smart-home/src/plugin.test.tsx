import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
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
import { placesApiRef } from '@beverts312/backstage-plugin-places-react';
import { smartHomeApiRef } from '@beverts312/backstage-plugin-smart-home-react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { DeviceControlsCard } from './components/DeviceControlsCard';
import { DeviceItemControls } from './components/DeviceItemControls';
import { ReadOnlyNote } from './components/ReadOnlyNote';
import { NO_PLACES, toListing } from './listing';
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
  spec: { type: 'room', owner: 'home', parent: 'house' },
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
    getDevice?: (ref: string) => Promise<DeviceItem>;
    getDevices?: (refs: string[]) => Promise<DeviceItem[]>;
    providers?: DeviceProviderInfo[];
    placesApi?: object;
  } = {},
) {
  const { denied = [], entities = [ALL, LAMP, LOST, OFFICE] } = options;
  const api = {
    getDevice: jest.fn(
      options.getDevice ??
        (async (ref: string) => {
          const item = ITEMS[ref];
          if (!item.state) {
            throw new Error(item.problem!.message);
          }
          return item;
        }),
    ),
    getDevices: jest.fn(
      options.getDevices ??
        (async (refs: string[]) => {
          if (refs.includes('device:default/lost')) {
            throw new Error('Other is slow');
          }
          return refs.map(ref => ITEMS[ref]);
        }),
    ),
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
      ...(options.placesApi
        ? [[placesApiRef, options.placesApi as any] as const]
        : []),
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

const NAMES = ['Everything', 'Hub', 'Lamp', 'Lost'];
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

  it('has a filter for what needs attention, also in the URL', async () => {
    const lamp = ITEMS['device:default/lamp'];
    const getDevices = async (refs: string[]) =>
      refs.map(ref =>
        ref === lamp.entityRef
          ? { ...lamp, state: { ...lamp.state!, reachable: false } }
          : ITEMS[ref],
      );
    renderPage('/smart-home?attention=true', { getDevices });
    await waitFor(() => expect(tiles()).toEqual(['Lamp']));
    expect(screen.getByText('1 of 3 devices')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Needs attention (1)' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    button.focus();
    await userEvent.keyboard(' ');
    expect(tiles()).toHaveLength(3);
    await userEvent.click(button);
    expect(tiles()).toEqual(['Lamp']);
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

describe('putting devices in rooms', () => {
  const OFFICE_REF = 'place:default/office';
  const refs = ['device:default/all', 'device:default/lost'];
  const HUB = entity('hub', 'Hub', { type: 'bridge', capabilities: [] });

  function setUp(options: Parameters<typeof createApis>[0] = {}) {
    let entities = [ALL, LAMP, LOST, HUB, OFFICE];
    const place = (placed: string[]) => {
      const relate = (type: string, targets: string[]) =>
        targets.map(targetRef => ({ type, targetRef }));
      entities = entities.map(each => {
        const ref = stringifyEntityRef(each);
        if (ref === OFFICE_REF) {
          return {
            ...each,
            relations: [...each.relations!, ...relate('hasPart', placed)],
          };
        }
        return placed.includes(ref)
          ? { ...each, relations: relate('partOf', [OFFICE_REF]) }
          : each;
      });
    };
    const placesApi = {
      hasBackend: jest.fn(async () => true),
      setPlaces: jest.fn(async (placements: { entityRef: string }[]) => {
        place(placements.map(({ entityRef }) => entityRef));
        return { commitUrl: 'https://github.example/commit/1' };
      }),
    };
    const now = () => catalogApiMock({ entities });
    renderPage('/smart-home', {
      placesApi,
      catalogApi: {
        getEntities: (query: any) => now().getEntities(query),
        getEntitiesByRefs: (query: any) => now().getEntitiesByRefs(query),
      },
      ...options,
    });
    return { placesApi };
  }

  beforeEach(() => {
    ITEMS['device:default/all'].roomHint = 'office';
    ITEMS['device:default/hub'] = {
      entityRef: 'device:default/hub',
      capabilities: {},
      state: { reachable: true },
    };
  });
  afterEach(() => {
    delete ITEMS['device:default/all'].roomHint;
    delete ITEMS['device:default/hub'];
  });

  it('puts several in one at once, and shows them there', async () => {
    const user = userEvent.setup();
    const { placesApi } = setUp();
    // The bridge isn't counted.
    expect(
      await screen.findByText('2 devices are in no room.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Set rooms' }));
    await waitFor(() =>
      expect(groups()).toEqual([['No room', 'Everything', 'Lost']]),
    );
    await user.click(screen.getByRole('checkbox', { name: 'Select all' }));
    await user.click(
      screen.getByRole('button', { name: 'Set room of 2 selected' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Where are these 2?',
    });
    expect(within(dialog).getByText('Everything, Lost')).toBeInTheDocument();
    await user.click(
      await within(dialog).findByRole('button', { name: /Choose a place/ }),
    );
    await user.click(await screen.findByRole('option', { name: /Office/ }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(placesApi.setPlaces.mock.calls).toEqual([
      [refs.map(entityRef => ({ entityRef, placeRef: OFFICE_REF }))],
    ]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), {
      timeout: 4000,
    });
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() =>
      expect(groups()).toEqual([
        ['Office', 'Everything', 'Lamp', 'Lost'],
        ['Groups and bridges', 'Hub'],
      ]),
    );
  });

  it('accepts what vendors suggest only when asked, and says why it failed', async () => {
    const user = userEvent.setup();
    const { placesApi } = setUp();
    const tile = within(await findTile('Everything'));
    expect(await tile.findByText('Suggested room: Office')).toBeInTheDocument();
    expect(placesApi.setPlaces).not.toHaveBeenCalled();
    placesApi.setPlaces.mockRejectedValueOnce(new Error('No repo'));
    await user.click(
      screen.getByRole('button', { name: 'Accept 1 suggestion' }),
    );
    expect(await screen.findByText('No repo')).toBeInTheDocument();
    expect(placesApi.setPlaces.mock.calls).toEqual([
      [[{ entityRef: refs[0], placeRef: OFFICE_REF }]],
    ]);
    // For one device, it is chosen already.
    await user.click(
      tile.getByRole('button', { name: 'Set room of Everything' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Where is Everything?',
    });
    expect(
      await within(dialog).findByRole('button', { name: /Office/ }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it.each([
    ['the places plugin', { placesApi: undefined }],
    ['the places backend', { placesApi: { hasBackend: async () => false } }],
  ])('offers nothing without %s', async (_, options) => {
    setUp(options);
    await findTile('Everything');
    await waitFor(() => expect(groups()).toHaveLength(3));
    // It would be there by now.
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(screen.queryByText(/in no room/)).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Select all' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Set room/ })).toBeNull();
  });
});

const renderWith = (element: JSX.Element, options = {}) => {
  const { apis } = createApis(options);
  return renderInTestApp(
    <TestApiProvider apis={apis as any}>
      {/* Permissions are cached, so give each test its own cache. */}
      <SWRConfig value={{ provider: () => new Map() }}>{element}</SWRConfig>
    </TestApiProvider>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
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
    NO_PLACES,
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

  it('has the devices of a recorder, also for who may not see its state', async () => {
    const recorder = entity('recorder', 'Recorder', {
      type: 'recorder',
      capabilities: [],
      model: 'Model 1',
    });
    recorder.relations = [
      { type: 'dependencyOf', targetRef: 'device:default/lamp' },
      { type: 'dependencyOf', targetRef: 'component:default/website' },
      { type: 'dependsOn', targetRef: 'device:default/lost' },
    ];
    const denied = await ResponseError.fromResponse(
      new Response(
        JSON.stringify({
          error: { name: 'E', message: 'Not allowed' },
          response: { statusCode: 403 },
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    await renderWith(
      <EntityProvider entity={recorder}>
        <DeviceControlsCard />
      </EntityProvider>,
      {
        getDevice: async () => {
          throw denied;
        },
      },
    );
    expect(await screen.findByText('Not allowed')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Model 1')).toBeInTheDocument();
    const list = within(screen.getByRole('list', { name: 'Its devices' }));
    expect(
      list.getAllByRole('link').map(link => link.getAttribute('href')),
    ).toEqual([expect.stringMatching(/device\/lamp$/)]);
  });

  it('has none for what others only belong to, such as a group', async () => {
    const lamp = {
      ...LAMP,
      relations: [{ type: 'dependencyOf', targetRef: 'device:default/all' }],
    };
    await renderWith(
      <EntityProvider entity={lamp}>
        <DeviceControlsCard />
      </EntityProvider>,
    );
    expect(await screen.findByText('Device ID')).toBeInTheDocument();
    expect(screen.queryByText('Its devices')).toBeNull();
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
    'plan-layer:smart-home/contact',
    'plan-layer:smart-home/leak',
    'room-section:smart-home/readings',
  ]) {
    expect(() => smartHomePlugin.getExtension(id as any)).not.toThrow();
  }
});
