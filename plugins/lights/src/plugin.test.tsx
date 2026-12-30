import { Entity } from '@backstage/catalog-model';
import { createFrontendPlugin } from '@backstage/frontend-plugin-api';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import {
  Device,
  DevicesBlueprint,
  DevicesData,
} from '@beverts312/backstage-plugin-lights-react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useSyncExternalStore } from 'react';
import { lightsPlugin } from './plugin';

const device = (name: string, more: Partial<Device> = {}): Device => ({
  id: name,
  name,
  controls: <p>Controls of {name}</p>,
  ...more,
});

/** A plugin whose devices can be changed. */
function createBrand(pluginId: string, brand: string, initial: DevicesData) {
  let data = initial;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    plugin: createFrontendPlugin({
      pluginId,
      extensions: [
        DevicesBlueprint.make({
          params: {
            brand,
            loader: async () => () =>
              useSyncExternalStore(subscribe, () => data),
          },
        }),
      ],
    }),
    set: (next: DevicesData) =>
      act(async () => {
        data = next;
        listeners.forEach(listener => listener());
      }),
  };
}

const A: DevicesData = {
  devices: [
    device('Lamp', {
      type: 'light',
      state: 'on',
      entityRef: 'resource:default/lamp',
    }),
    device('Heating', { type: 'thermostat', state: 'off', room: 'Office' }),
  ],
};
const B: DevicesData = {
  devices: [device('Wall switch', { type: 'switch', state: 'offline' })],
};

const OFFICE: Entity = {
  apiVersion: 'places.beverts312.io/v1alpha1',
  kind: 'Place',
  metadata: { name: 'office', title: 'Office' },
  spec: { type: 'room' },
  relations: [{ type: 'hasPart', targetRef: 'resource:default/lamp' }],
};

const render = (
  brands: { plugin: ReturnType<typeof createFrontendPlugin> }[],
  options: { path?: string; catalogApi?: object } = {},
) =>
  renderTestApp({
    features: [lightsPlugin, ...brands.map(({ plugin }) => plugin)],
    apis: [
      [
        catalogApiRef,
        (options.catalogApi as any) ?? catalogApiMock({ entities: [OFFICE] }),
      ],
    ],
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
    initialRouteEntries: [options.path ?? '/devices'],
  });

const renderBoth = (path?: string) =>
  render([createBrand('a', 'Brand A', A), createBrand('b', 'Brand B', B)], {
    path,
  });

const tiles = (element: HTMLElement = document.body) =>
  within(element)
    .queryAllByRole('group')
    .map(group => group.getAttribute('aria-label'))
    .filter(name => ['Lamp', 'Heating', 'Wall switch'].includes(name!));

const groups = () =>
  screen
    .queryAllByRole('region')
    // The app has one for notifications.
    .filter(region => within(region).queryByRole('heading', { level: 2 }))
    .map(region => [
      within(region).getByRole('heading', { level: 2 }).textContent,
      ...tiles(region),
    ]);

async function choose(facet: string, value: string) {
  await userEvent.click(
    screen.getByRole('button', { name: new RegExp(`${facet}$`) }),
  );
  await userEvent.click(await screen.findByRole('option', { name: value }));
  await userEvent.keyboard('{Escape}');
}

describe('lightsPlugin', () => {
  it('groups the devices of all brands', async () => {
    renderBoth();
    expect(await screen.findByText('Controls of Wall switch')).toBeVisible();
    await waitFor(() =>
      expect(groups()).toEqual([
        ['Brand A', 'Heating', 'Lamp'],
        ['Brand B', 'Wall switch'],
      ]),
    );
    expect(screen.getByRole('link', { name: 'Lamp' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/lamp',
    );

    await userEvent.click(screen.getByRole('radio', { name: 'Room' }));
    expect(groups()).toEqual([
      ['Office', 'Heating', 'Lamp'],
      ['No room', 'Wall switch'],
    ]);
    await userEvent.click(screen.getByRole('radio', { name: 'Type' }));
    expect(groups()).toEqual([
      ['Light', 'Lamp'],
      ['Switch', 'Wall switch'],
      ['Thermostat', 'Heating'],
    ]);
    await userEvent.click(screen.getByRole('radio', { name: 'None' }));
    expect(groups()).toEqual([]);
    expect(tiles()).toEqual(['Heating', 'Lamp', 'Wall switch']);
  });

  it('filters by name', async () => {
    renderBoth();
    await screen.findByText('Controls of Wall switch');
    const search = screen.getByRole('searchbox', { name: 'Filter by name' });
    await userEvent.type(search, 'lam');
    expect(search).toHaveValue('lam');
    expect(tiles()).toEqual(['Lamp']);
    expect(screen.getByText('1 of 3 devices')).toBeInTheDocument();
    await userEvent.type(search, 'x');
    expect(screen.getByText('No device matches.')).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'Clear filters' }),
    );
    expect(tiles()).toHaveLength(3);
  });

  it.each([
    ['Room', 'Office', ['Heating', 'Lamp']],
    ['Brand', 'Brand B', ['Wall switch']],
    ['Type', 'Thermostat', ['Heating']],
    ['State', 'On', ['Lamp']],
  ])('filters by %s', async (facet, value, expected) => {
    renderBoth();
    await screen.findByText('Controls of Wall switch');
    await choose(facet, value);
    await waitFor(() => expect(tiles()).toEqual(expected));
  });

  it('gets the grouping and filters from the URL', async () => {
    renderBoth('/devices?groupBy=type&state=On&state=Offline');
    await screen.findByText('Controls of Wall switch');
    await waitFor(() =>
      expect(groups()).toEqual([
        ['Light', 'Lamp'],
        ['Switch', 'Wall switch'],
      ]),
    );
  });

  it('follows the state', async () => {
    const a = createBrand('a', 'Brand A', A);
    render([a], { path: '/devices?state=On' });
    expect(await screen.findByText('Controls of Lamp')).toBeInTheDocument();
    await a.set({
      devices: A.devices!.map(item => ({
        ...item,
        state: item.name === 'Lamp' ? 'off' : 'on',
      })),
    });
    expect(tiles()).toEqual(['Heating']);
  });

  it('says what a brand has to say, unless it is filtered out', async () => {
    render([
      createBrand('a', 'Brand A', {
        ...A,
        isReadOnly: true,
        footnote: 'It is slow.',
      }),
      createBrand('b', 'Brand B', { notice: <p>Not set up</p> }),
    ]);
    const about = await screen.findByRole('group', { name: 'About Brand B' });
    expect(within(about).getByText('Not set up')).toBeInTheDocument();
    expect(
      await screen.findByText(
        'You can see these devices, but not control them: Brand A.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Brand A: It is slow.')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull();
    await choose('Brand', 'Brand A');
    await waitFor(() => expect(screen.queryByText('Not set up')).toBeNull());
  });

  it('keeps the other devices when a brand or a device breaks', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const Broken = () => {
      throw new Error('broken');
    };
    const broken = createFrontendPlugin({
      pluginId: 'c',
      extensions: [
        DevicesBlueprint.make({
          params: {
            brand: 'Brand C',
            loader: async () => () => {
              throw new Error('broken');
            },
          },
        }),
      ],
    });
    render([
      { plugin: broken },
      createBrand('a', 'Brand A', A),
      createBrand('b', 'Brand B', {
        devices: [device('Wall switch', { controls: <Broken /> })],
      }),
    ]);
    expect(await screen.findByText('Controls of Lamp')).toBeInTheDocument();
    await waitFor(() =>
      expect(tiles()).toEqual(['Heating', 'Lamp', 'Wall switch']),
    );
    log.mockRestore();
  });

  it('has the rooms of the brands without the catalog', async () => {
    render([createBrand('a', 'Brand A', A)], {
      path: '/devices?groupBy=room',
      catalogApi: {
        getEntities: async () => {
          throw new Error('no catalog');
        },
      },
    });
    expect(
      await screen.findByText('Could not load in which rooms the devices are'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(groups()).toEqual([
        ['Office', 'Heating'],
        ['No room', 'Lamp'],
      ]),
    );
  });

  it('says that no plugin adds devices', async () => {
    render([]);
    expect(
      await screen.findByText('No installed plugin adds devices to this page.'),
    ).toBeInTheDocument();
  });
});
