import { Entity } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { signalApiRef } from '@backstage/plugin-signals-react';
import {
  KasaDevice,
  KasaEvent,
  KasaStateChange,
} from '@beverts312/backstage-plugin-kasa-common';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { kasaApiRef } from '../api';
import { KasaControlsCard } from './KasaControlsCard';

const REF = 'resource:default/lamp';

const entity = (isKasa = true): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'lamp',
    annotations: { 'kasa.beverts312.io/device': String(isKasa) },
  },
});

const PLUG: KasaDevice = {
  entityRef: REF,
  name: 'Lamp',
  type: 'plug',
  model: 'HS103',
  hardware: '5.0',
  firmware: '1.0.3',
  signalDbm: -50,
  on: false,
  protected: false,
  reachable: true,
  lastSeenAt: '2026-01-02T03:04:05.000Z',
};
const DIMMER: KasaDevice = { ...PLUG, type: 'dimmer', brightness: 60 };
const STRIP: KasaDevice = {
  ...PLUG,
  type: 'power-strip',
  protected: true,
  on: true,
  outlets: [
    { outlet: 1, name: 'Monitor', on: false, protected: false },
    { outlet: 2, name: 'Freezer', on: true, protected: true },
  ],
};

const failure = (status: number, name: string, message: string) =>
  ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name, message },
        response: { statusCode: status },
      }),
      { status, headers: { 'Content-Type': 'application/json' } },
    ),
  );

async function render(
  options: {
    device?: KasaDevice;
    allowed?: boolean;
    loadError?: Error;
    entity?: Entity;
  } = {},
) {
  const { allowed = true } = options;
  const backend = { device: options.device ?? PLUG };
  const api = {
    listDevices: jest.fn(),
    getDevice: jest.fn(async (_: string) => {
      if (options.loadError) {
        throw options.loadError;
      }
      return backend.device;
    }),
    changeState: jest.fn(
      async (_: string, { outlet, ...change }: KasaStateChange) => {
        const { device } = backend;
        backend.device = {
          ...device,
          on: true,
          ...(outlet ? {} : change),
          ...(device.outlets && {
            outlets: device.outlets.map(item =>
              item.outlet === outlet ? { ...item, ...change } : item,
            ),
          }),
        };
        return backend.device;
      },
    ),
  };
  let emit: (event: KasaEvent) => void = () => {};
  const signals = {
    subscribe: (_channel: string, onMessage: any) => {
      emit = onMessage;
      return { unsubscribe: () => {} };
    },
  };
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [kasaApiRef, api],
        [signalApiRef, signals],
        mockApis.permission({
          authorize: () =>
            allowed ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
        }),
      ]}
    >
      <SWRConfig value={{ provider: () => new Map() }}>
        <EntityProvider entity={options.entity ?? entity()}>
          <KasaControlsCard />
        </EntityProvider>
      </SWRConfig>
    </TestApiProvider>,
  );
  return { api, backend, emit: (event: KasaEvent) => act(() => emit(event)) };
}

const findSwitch = (name: string) => screen.findByRole('switch', { name });

describe('KasaControlsCard', () => {
  it('switches a plug with the keyboard', async () => {
    const { api } = await render();
    const toggle = await findSwitch('On');
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    act(() => toggle.focus());
    await userEvent.keyboard(' ');
    expect(toggle).toBeChecked();
    expect(api.changeState.mock.calls).toEqual([[REF, { on: true }]]);
  });

  it('dims a dimmer', async () => {
    const { api } = await render({ device: DIMMER });
    const slider = await screen.findByRole('slider', { name: 'Brightness' });
    await waitFor(() => expect(slider).toBeEnabled());
    fireEvent.change(slider, { target: { value: '20' } });
    expect(api.changeState.mock.calls).toEqual([[REF, { brightness: 20 }]]);
    expect(await findSwitch('On')).toBeChecked();
  });

  it('switches an outlet of a strip, but not a protected one', async () => {
    const { api } = await render({ device: STRIP });
    const monitor = await findSwitch('Monitor');
    await waitFor(() => expect(monitor).toBeEnabled());
    const freezer = await findSwitch('Freezer');
    expect(freezer).toBeChecked();
    expect(freezer).toBeDisabled();
    expect(screen.getAllByText(/^Protected/)).toHaveLength(1);
    await userEvent.click(monitor);
    expect(monitor).toBeChecked();
    expect(api.changeState.mock.calls).toEqual([
      [REF, { on: true, outlet: 1 }],
    ]);
  });

  it('shows a protected device, and why it has no controls', async () => {
    await render({ device: { ...DIMMER, on: true, protected: true } });
    const toggle = await findSwitch('On');
    expect(toggle).toBeChecked();
    expect(toggle).toBeDisabled();
    expect(screen.getByText('Brightness 60%')).toBeInTheDocument();
    expect(screen.getByText(/^Protected, so it can't/)).toBeInTheDocument();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  });

  it.each([
    ['on, at 60%', { ...DIMMER, on: true }],
    ['off', PLUG],
    ['Monitor off, Freezer on', STRIP],
  ])('says that an offline device was %s, without a switch', async (was, d) => {
    await render({
      device: { ...d, reachable: false, signalDbm: undefined },
    });
    expect(
      await screen.findByText(new RegExp(`^Last seen .*2026.*then: ${was}\\.`)),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Offline')).toHaveLength(2);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByText('Wi-Fi signal')).not.toBeInTheDocument();
    expect(screen.getByText('1.0.3')).toBeInTheDocument();
  });

  it('does not say what a device is that never answered', async () => {
    await render({
      device: {
        entityRef: REF,
        name: 'Lamp',
        protected: false,
        reachable: false,
      },
    });
    expect(
      await screen.findByText(/not known whether it is on/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByText('Firmware')).not.toBeInTheDocument();
  });

  it.each([
    ['Strong (-50 dBm)', -50],
    ['Fair (-70 dBm)', -70],
    ['Weak (-78 dBm)', -78],
  ])('shows the signal as %s', async (text, signalDbm) => {
    await render({ device: { ...PLUG, signalDbm } });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByText('Online')).toBeInTheDocument();
    expect(screen.getByText('HS103, hardware 5.0')).toBeInTheDocument();
  });

  it.each([
    ['On', PLUG],
    ['Monitor', STRIP],
  ])('is read-only without permission: %s', async (name, device) => {
    await render({ allowed: false, device });
    expect(
      await screen.findByText('You can see this, but not control it.'),
    ).toBeInTheDocument();
    expect(await findSwitch(name)).toBeDisabled();
  });

  it('follows changes made elsewhere', async () => {
    const { api, backend, emit } = await render();
    const toggle = await findSwitch('On');
    backend.device = { ...PLUG, on: true };
    emit({ entityRefs: ['resource:default/other'] });
    expect(api.getDevice).toHaveBeenCalledTimes(1);
    emit({ entityRefs: [REF] });
    await waitFor(() => expect(toggle).toBeChecked());
  });

  it('undoes a change that fails, and says why', async () => {
    const { api } = await render();
    api.changeState.mockRejectedValue(
      await failure(503, 'ServiceUnavailableError', "It can't be reached"),
    );
    const toggle = await findSwitch('On');
    await waitFor(() => expect(toggle).toBeEnabled());
    await userEvent.click(toggle);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "It can't be reached",
    );
    expect(toggle).not.toBeChecked();
  });

  it('explains an entity that is not connected', async () => {
    await render({ loadError: await failure(404, 'NotFoundError', 'x') });
    expect(await screen.findByText('Not connected yet')).toBeInTheDocument();
  });

  it('renders nothing for other entities', async () => {
    await render({ entity: entity(false) });
    expect(screen.queryByText('Controls')).not.toBeInTheDocument();
  });
});
