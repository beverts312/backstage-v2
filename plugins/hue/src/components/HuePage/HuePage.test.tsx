import { ResponseError } from '@backstage/errors';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { signalApiRef } from '@backstage/plugin-signals-react';
import {
  HueEvent,
  HueResourceList,
  HueResourceWithState,
  HueStateChange,
  HueTargetRef,
} from '@beverts312/backstage-plugin-hue-common';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { hueApiRef } from '../../api';
import { HuePage } from './HuePage';

const resource = (
  type: HueResourceWithState['type'],
  name: string,
  lights?: string[],
): HueResourceWithState => ({
  bridge: 'home',
  resourceId: name,
  type,
  name,
  lights,
  capabilities: {
    brightness: true,
    color: true,
    temperature: { min: 2000, max: 6500 },
  },
  state: { on: true, brightness: 60, reachable: true },
});

const HOME: HueResourceList = {
  bridges: [{ name: 'home', connection: 'connected' }],
  items: [
    resource('room', 'Office', ['Lamp', 'Ceiling']),
    resource('light', 'Lamp'),
    resource('light', 'Ceiling'),
    resource('light', 'Garage'),
    resource('zone', 'Downstairs', ['Lamp', 'Garage']),
  ],
};

async function render(
  options: { list?: HueResourceList; error?: Error; allowed?: boolean } = {},
) {
  const backend = { list: options.list ?? HOME, error: options.error };
  const find = ({ resourceId }: HueTargetRef) =>
    backend.list.items.find(item => item.resourceId === resourceId)!;
  const api = {
    listResources: jest.fn(async () => {
      if (backend.error) {
        throw backend.error;
      }
      return backend.list;
    }),
    getResource: jest.fn(async (target: HueTargetRef) => find(target)),
    changeState: jest.fn(
      async (target: HueTargetRef, change: HueStateChange) => ({
        ...find(target),
        state: { ...find(target).state!, on: true, ...change },
      }),
    ),
  };
  const listeners = new Set<(event: HueEvent) => void>();
  const signals = {
    subscribe: (_channel: string, onMessage: any) => {
      listeners.add(onMessage);
      return { unsubscribe: () => listeners.delete(onMessage) };
    },
  };
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [hueApiRef, api],
        [signalApiRef, signals],
        [
          catalogApiRef,
          catalogApiMock({
            entities: [
              {
                apiVersion: 'backstage.io/v1alpha1',
                kind: 'Resource',
                metadata: {
                  name: 'hue-light-1',
                  annotations: {
                    'hue.beverts312.io/bridge': 'home',
                    'hue.beverts312.io/resource-id': 'Lamp',
                  },
                },
                spec: { type: 'hue-light' },
              },
            ],
          }),
        ],
        mockApis.permission({
          authorize:
            options.allowed === false
              ? AuthorizeResult.DENY
              : AuthorizeResult.ALLOW,
        }),
      ]}
    >
      <SWRConfig value={{ provider: () => new Map() }}>
        <HuePage />
      </SWRConfig>
    </TestApiProvider>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );
  return {
    api,
    backend,
    listeners,
    signal: (event: HueEvent) =>
      act(async () => listeners.forEach(listener => listener(event))),
  };
}

const tile = (name: string) => screen.findByRole('group', { name });
const tiles = () =>
  screen
    .queryAllByRole('group')
    .map(group => group.getAttribute('aria-label'))
    .filter(name => /Office|Lamp|Ceiling|Garage|Downstairs/.test(name ?? ''));
const power = async (name: string) =>
  within(await tile(name)).getByRole('switch', { name: 'On' });

describe('HuePage', () => {
  it('has a control for each room, light and zone', async () => {
    const { api } = await render();
    const office = await screen.findByRole('region', { name: 'Office' });
    expect(within(office).getAllByRole('switch')).toHaveLength(3);
    expect(tiles()).toEqual([
      'All of Office',
      'Ceiling',
      'Lamp',
      'Garage',
      'Downstairs',
    ]);
    await userEvent.click(await power('All of Office'));
    await waitFor(() =>
      expect(api.changeState).toHaveBeenCalledWith(
        expect.objectContaining({ bridge: 'home', resourceId: 'Office' }),
        { on: false },
      ),
    );
  });

  it('links to the entities that there are', async () => {
    await render();
    expect(await screen.findByRole('link', { name: 'Lamp' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/hue-light-1',
    );
    expect(screen.queryByRole('link', { name: 'Garage' })).toBeNull();
    expect(screen.getByText('Garage')).toBeInTheDocument();
  });

  it('has color and temperature behind a button', async () => {
    await render();
    const lamp = within(await tile('Lamp'));
    expect(lamp.getAllByRole('slider')).toHaveLength(1);
    expect(lamp.queryByLabelText('Color')).toBeNull();
    const more = lamp.getByRole('button', { name: 'Color and white' });
    await userEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(lamp.getAllByRole('slider')).toHaveLength(2);
    expect(lamp.getByLabelText('Color')).toBeInTheDocument();
  });

  it('filters', async () => {
    await render();
    await tile('Lamp');
    const filter = screen.getByRole('searchbox', { name: 'Filter by name' });
    await userEvent.type(filter, 'lam');
    expect(tiles()).toEqual(['Lamp']);
    await userEvent.type(filter, 'x');
    expect(tiles()).toEqual([]);
    expect(
      screen.getByText('Nothing has that in its name.'),
    ).toBeInTheDocument();
  });

  it('follows changes made elsewhere, without getting the list again', async () => {
    const { api, backend, signal } = await render();
    expect(await power('Lamp')).toBeChecked();
    api.listResources.mockClear();
    api.getResource.mockClear();
    backend.list = {
      ...HOME,
      items: HOME.items.map(item =>
        item.name === 'Lamp'
          ? { ...item, state: { on: false, reachable: true } }
          : item,
      ),
    };
    await signal({ type: 'state', bridge: 'home', resourceIds: ['Lamp'] });
    await waitFor(async () => expect(await power('Lamp')).not.toBeChecked());
    expect(await power('Ceiling')).toBeChecked();
    expect(api.getResource).toHaveBeenCalledTimes(1);
    expect(api.listResources).not.toHaveBeenCalled();
  });

  it('shows lights that are added, and that a bridge goes offline', async () => {
    const { backend, signal } = await render();
    await tile('Lamp');
    backend.list = {
      ...HOME,
      items: [...HOME.items, resource('light', 'Lamp 2')],
    };
    await signal({ type: 'resources', bridge: 'home' });
    expect(await tile('Lamp 2')).toBeInTheDocument();

    backend.list = {
      bridges: [{ name: 'home', connection: 'disconnected' as any }],
      items: [],
    };
    await signal({ type: 'connection', bridge: 'home', connected: false });
    expect(
      await screen.findByText("The Hue bridge 'home' is offline"),
    ).toBeInTheDocument();
    expect(tiles()).toEqual([]);

    backend.list = HOME;
    await signal({ type: 'connection', bridge: 'home', connected: true });
    expect(await tile('Lamp')).toBeInTheDocument();
    expect(screen.queryByText(/is offline/)).toBeNull();
  });

  it('keeps the lights if getting the list again fails', async () => {
    const { backend, signal } = await render();
    await tile('Lamp');
    backend.error = new Error('no network');
    await signal({ type: 'resources', bridge: 'home' });
    expect(await screen.findByText('no network')).toBeInTheDocument();
    expect(await tile('Lamp')).toBeInTheDocument();
  });

  it('is disabled for users who may only look, and says so once', async () => {
    await render({ allowed: false });
    expect(
      await screen.findByText(/You can see the lights, but not control them/),
    ).toBeInTheDocument();
    expect(await power('Lamp')).toBeDisabled();
    expect(screen.queryByText(/You can see this/)).toBeNull();
  });

  it('explains that the user may not see lights', async () => {
    const error = await ResponseError.fromResponse(
      new Response('{}', { status: 403 }),
    );
    await render({ error });
    expect(
      await screen.findByText('You are not allowed to see this'),
    ).toBeInTheDocument();
  });

  it('says what to do without a bridge, or lights', async () => {
    await render({ list: { bridges: [], items: [] } });
    expect(
      await screen.findByText(/No Hue bridge is set up/),
    ).toBeInTheDocument();
  });
});
