import { ResponseError } from '@backstage/errors';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { signalApiRef } from '@backstage/plugin-signals-react';
import {
  KasaDevice,
  KasaEvent,
  KasaStateChange,
} from '@beverts312/backstage-plugin-kasa-common';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { kasaApiRef } from '../../api';
import { KasaPage } from './KasaPage';

const refOf = (name: string) =>
  `resource:default/${name.toLowerCase().replace(' ', '-')}`;

const device = (name: string, more: Partial<KasaDevice> = {}): KasaDevice => ({
  entityRef: refOf(name),
  name,
  protected: false,
  reachable: true,
  model: 'HS103',
  signalDbm: -50,
  on: false,
  ...more,
});

const DEVICES = [
  device('Plug 10', { on: true }),
  device('Plug 2', { signalDbm: -80 }),
  device('Strip', {
    on: true,
    outlets: [
      { outlet: 1, name: 'Monitor', on: true, protected: false },
      { outlet: 2, name: 'Freezer', on: true, protected: true },
    ],
  }),
  // It was on, with a weak signal, when it was last seen.
  device('Fan', { on: true, reachable: false, signalDbm: -80 }),
];

const failure = (status: number) =>
  ResponseError.fromResponse(
    new Response(JSON.stringify({ error: { name: 'E', message: 'why' } }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );

async function render(
  options: { devices?: KasaDevice[]; error?: Error; allowed?: boolean } = {},
) {
  const backend = {
    devices: options.devices ?? DEVICES,
    error: options.error,
  };
  const find = (ref: string) =>
    backend.devices.find(({ entityRef }) => entityRef === ref)!;
  const api = {
    listDevices: jest.fn(async () => {
      if (backend.error) {
        throw backend.error;
      }
      return { items: backend.devices };
    }),
    getDevice: jest.fn(async (ref: string) => find(ref)),
    changeState: jest.fn(async (ref: string, change: KasaStateChange) => {
      const changed = { ...find(ref), on: change.on };
      backend.devices = backend.devices.map(item =>
        item.entityRef === ref ? changed : item,
      );
      return changed;
    }),
  };
  const listeners = new Set<(event: KasaEvent) => void>();
  const signals = {
    subscribe: (_channel: string, onMessage: any) => {
      listeners.add(onMessage);
      return { unsubscribe: () => listeners.delete(onMessage) };
    },
  };
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [kasaApiRef, api],
        [signalApiRef, signals],
        mockApis.permission({
          authorize:
            options.allowed === false
              ? AuthorizeResult.DENY
              : AuthorizeResult.ALLOW,
        }),
      ]}
    >
      <SWRConfig value={{ provider: () => new Map() }}>
        <KasaPage />
      </SWRConfig>
    </TestApiProvider>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );
  return {
    api,
    backend,
    signal: (...names: string[]) =>
      act(async () =>
        listeners.forEach(listener =>
          listener({ entityRefs: names.map(refOf) }),
        ),
      ),
  };
}

const tile = (name: string) => screen.findByRole('group', { name });
const tiles = () =>
  screen
    .getAllByRole('heading', { level: 2 })
    .map(heading => heading.textContent);
const show = (name: string) =>
  userEvent.click(screen.getByRole('radio', { name }));

describe('KasaPage', () => {
  it('has each device by name, with its controls and entity', async () => {
    const { api } = await render();
    const plug = within(await tile('Plug 10'));
    expect(tiles()).toEqual(['Fan', 'Plug 2', 'Plug 10', 'Strip']);
    expect(plug.getByRole('link', { name: 'Plug 10' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/plug-10',
    );
    const toggle = plug.getByRole('switch', { name: 'On' });
    await waitFor(() => expect(toggle).toBeEnabled());
    await userEvent.click(toggle);
    expect(api.changeState.mock.calls).toEqual([
      [refOf('Plug 10'), { on: false }],
    ]);
    const strip = within(await tile('Strip'));
    expect(strip.getByRole('switch', { name: 'Monitor' })).toBeChecked();
    expect(strip.getByRole('switch', { name: 'Freezer' })).toBeDisabled();
    expect(
      within(await tile('Fan')).queryByRole('switch'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('HS103')).not.toBeInTheDocument();
  });

  it('filters by what is on, offline or has a weak signal', async () => {
    await render();
    await tile('Fan');
    await show('On (2)');
    expect(tiles()).toEqual(['Plug 10', 'Strip']);
    await show('Offline (1)');
    expect(tiles()).toEqual(['Fan']);
    await show('Weak signal (1)');
    expect(tiles()).toEqual(['Plug 2']);
    await show('All (4)');
    expect(tiles()).toHaveLength(4);
  });

  it('searches the names of devices and outlets', async () => {
    await render();
    await tile('Fan');
    const search = screen.getByRole('searchbox');
    await userEvent.type(search, 'PLUG');
    expect(tiles()).toEqual(['Plug 2', 'Plug 10']);
    await show('On (1)');
    expect(tiles()).toEqual(['Plug 10']);
    await userEvent.clear(search);
    await userEvent.type(search, 'freez');
    expect(tiles()).toEqual(['Strip']);
    await userEvent.type(search, 'x');
    expect(screen.getByText('No device matches.')).toBeInTheDocument();
  });

  it('follows changes, also in the filters', async () => {
    const { backend, signal } = await render();
    const toggle = within(await tile('Plug 2')).getByRole('switch');
    backend.devices = backend.devices.map(item =>
      item.name === 'Plug 2' ? { ...item, on: true } : item,
    );
    await signal('Plug 2');
    await waitFor(() => expect(toggle).toBeChecked());
    await show('On (3)');
    expect(tiles()).toEqual(['Plug 2', 'Plug 10', 'Strip']);
  });

  it('shows devices that are added, and keeps them if that fails', async () => {
    const { backend, signal } = await render();
    await tile('Fan');
    backend.devices = [...backend.devices, device('Lamp')];
    await signal('Lamp');
    expect(await tile('Lamp')).toBeInTheDocument();
    backend.error = await failure(503);
    await signal('Lamp');
    expect(await screen.findByText('Kasa is not available')).toBeVisible();
    expect(tiles()).toHaveLength(5);
  });

  it('is disabled for users who may only look, and says so once', async () => {
    await render({ allowed: false });
    expect(
      await screen.findByText(/see the devices, but not control them/),
    ).toBeInTheDocument();
    expect(within(await tile('Plug 2')).getByRole('switch')).toBeDisabled();
    expect(screen.queryByText(/You can see this/)).not.toBeInTheDocument();
  });

  it('explains why there is nothing', async () => {
    await render({ devices: [] });
    expect(
      await screen.findByText(/There are no Kasa devices in the catalog/),
    ).toBeInTheDocument();
  });

  it('explains an error', async () => {
    await render({ error: await failure(403) });
    expect(
      await screen.findByText('You are not allowed to see this'),
    ).toBeInTheDocument();
  });
});
