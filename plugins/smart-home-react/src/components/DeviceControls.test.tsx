import { ResponseError } from '@backstage/errors';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { signalApiRef } from '@backstage/plugin-signals-react';
import {
  applyDeviceChange,
  DeviceChange,
  DeviceItem,
  DeviceState,
  SmartHomeEvent,
  SnapshotResult,
  ThermostatState,
} from '@beverts312/backstage-plugin-smart-home-common';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactNode, useState } from 'react';
import { SWRConfig } from 'swr';
import { installFakeWebRtc } from '../__testUtils__/webRtc';
import { smartHomeApiRef } from '../api';
import { DeviceControls, DeviceControlsProps } from './DeviceControls';

const REF = 'device:default/a';
const READ_ONLY = 'You can see this, but not control it.';
const observedAt = '2026-01-02T03:04:05.000Z';

const device = (
  capabilities: DeviceItem['capabilities'],
  state: Partial<DeviceState>,
): DeviceItem => ({
  entityRef: REF,
  capabilities,
  state: { reachable: true, ...state },
});
const PLUG = device(
  { switch: {} },
  { switch: { on: false, protected: false } },
);
const LAMP = device(
  {
    light: {
      brightness: true,
      color: true,
      temperature: { min: 2010, max: 6490 },
    },
  },
  { light: { on: false, brightness: 60, temperature: 3000 } },
);
const STRIP = device(
  { switch: {} },
  {
    switch: {
      on: true,
      protected: true,
      outlets: [
        { outlet: 1, name: 'Monitor', on: false, protected: false },
        { outlet: 2, name: 'Freezer', on: true, protected: true },
      ],
    },
  },
);
const hall = (
  state: ThermostatState = {},
  capabilities: object = {},
): DeviceItem =>
  device(
    {
      thermostat: {
        scale: 'celsius',
        modes: ['heat', 'cool', 'heat-cool', 'off'],
        eco: true,
        limits: { minCelsius: 10, maxCelsius: 30 },
        ...capabilities,
      },
    },
    {
      thermostat: {
        temperatureCelsius: 19.3,
        humidityPercent: 41,
        mode: 'heat',
        eco: false,
        hvac: 'heating',
        heatCelsius: 20,
        ...state,
      },
    },
  );
const DOORBELL = device(
  {
    camera: { live: true, hasBattery: true },
    sensor: { measures: ['motion', 'temperature'] },
  },
  {
    camera: { lastEvent: { kind: 'ding', at: observedAt } },
    sensor: { motion: { detected: true, observedAt } },
  },
);
const offline = (item: DeviceItem): DeviceItem => ({
  ...item,
  state: { ...item.state!, reachable: false },
});

const failure = (status: number, message: string) =>
  ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name: 'E', message },
        response: { statusCode: status },
      }),
      { status, headers: { 'Content-Type': 'application/json' } },
    ),
  );

async function render(
  item: DeviceItem,
  options: {
    /** Names of permissions that are not given, without `smart-home.`. */
    denied?: string[];
    loadError?: Error;
    config?: object;
    spec?: Partial<DeviceControlsProps['spec']>;
    props?: Partial<DeviceControlsProps>;
    hasSignals?: boolean;
  } = {},
) {
  const { denied = [], hasSignals = true } = options;
  const backend = { item, loadError: options.loadError };
  const api = {
    getDevice: jest.fn(async (_: string) => {
      if (backend.loadError) {
        throw backend.loadError;
      }
      return backend.item;
    }),
    getDevices: jest.fn(),
    listProviders: jest.fn(),
    changeDevice: jest.fn(async (_: string, change: DeviceChange) => {
      const state = applyDeviceChange(backend.item.state!, change);
      backend.item = { ...backend.item, state };
      return backend.item;
    }),
    getSnapshot: jest.fn(
      async (_: string): Promise<SnapshotResult> => ({
        image: { contentType: 'image/jpeg', data: 'AAAA', takenAt: observedAt },
      }),
    ),
    startLive: jest.fn(async (_: string, _request: object) => ({
      id: 'live-1',
      answer: 'answer',
      durationMs: 60_000,
    })),
    endLive: jest.fn(async (_: string) => {}),
  };
  let emit: (event: SmartHomeEvent) => void = () => {};
  const subscribe = jest.fn((_channel: string, onMessage: any) => {
    emit = onMessage;
    return { unsubscribe: () => {} };
  });
  let setShown: (isShown: boolean) => void;
  /** Like a page that can be left. */
  function Page({ children }: { children: ReactNode }) {
    const [isShown, set] = useState(true);
    setShown = set;
    return <>{isShown && children}</>;
  }
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [smartHomeApiRef, api],
        ...(hasSignals ? [[signalApiRef, { subscribe }] as const] : []),
        mockApis.config({ data: { smartHome: options.config ?? {} } as any }),
        mockApis.permission({
          authorize: ({ permission }) =>
            denied.includes(permission.name.replace('smart-home.', ''))
              ? AuthorizeResult.DENY
              : AuthorizeResult.ALLOW,
        }),
      ]}
    >
      {/* Permissions are cached, so give each test its own cache. */}
      <SWRConfig value={{ provider: () => new Map() }}>
        <Page>
          <DeviceControls
            entityRef={REF}
            name="Thing"
            spec={{
              provider: 'acme',
              deviceId: '1',
              type: 'accessory',
              protected: false,
              ...options.spec,
            }}
            {...options.props}
          />
        </Page>
      </SWRConfig>
    </TestApiProvider>,
  );
  return {
    api,
    backend,
    subscribe,
    sent: () => api.changeDevice.mock.calls.map(([, change]) => change),
    leave: () => act(async () => setShown(false)),
    comeBack: () => act(async () => setShown(true)),
    signal: (event: SmartHomeEvent) => act(async () => emit(event)),
  };
}

const findSwitch = (name = 'On') => screen.findByRole('switch', { name });
const button = (name: string) => screen.getByRole('button', { name });
const mode = (name: string) => screen.findByRole('radio', { name });
const target = (name: string) => within(screen.getByRole('group', { name }));
const stateOf = (deviceId: string): SmartHomeEvent => ({
  type: 'state',
  capabilities: ['switch'],
  devices: [{ provider: 'acme', deviceId }],
});
const allControls = () =>
  ['button', 'radio', 'switch', 'slider'].flatMap(role =>
    screen.queryAllByRole(role),
  );
const slow = { timeout: 3_000 };

describe('DeviceControls', () => {
  it('switches a plug with the keyboard', async () => {
    const { api } = await render(PLUG);
    const toggle = await findSwitch();
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();
    // There is only one part, so it needs no name.
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    act(() => toggle.focus());
    await userEvent.keyboard(' ');
    expect(toggle).toBeChecked();
    expect(api.changeDevice.mock.calls).toEqual([
      [REF, { switch: { on: true } }],
    ]);
  });

  it('follows signals about this device only', async () => {
    const { api, backend, signal, subscribe } = await render(PLUG);
    const toggle = await findSwitch();
    expect(subscribe).toHaveBeenCalledWith('smart-home', expect.any(Function));
    backend.item = device(
      { switch: {} },
      { switch: { on: true, protected: false } },
    );
    await signal(stateOf('2'));
    expect(api.getDevice).toHaveBeenCalledTimes(1);
    await signal(stateOf('1'));
    await waitFor(() => expect(toggle).toBeChecked());
    await signal({ type: 'devices' });
    expect(api.getDevice).toHaveBeenCalledTimes(3);
  });

  it('works without signals', async () => {
    await render(PLUG, { hasSignals: false });
    expect(await findSwitch()).toBeInTheDocument();
  });

  it.each([
    [400, "It can't be reached"],
    [429, 'Try again in 60 seconds'],
  ])('undoes a change after a %s, and says why', async (status, message) => {
    const { api } = await render(PLUG);
    api.changeDevice.mockRejectedValue(await failure(status, message));
    const toggle = await findSwitch();
    await waitFor(() => expect(toggle).toBeEnabled());
    await userEvent.click(toggle);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(toggle).not.toBeChecked();
  });

  it.each([
    [403, 'You are not allowed to see devices'],
    [404, 'Not connected'],
    [429, 'Too many requests'],
    [500, 'Could not get the state'],
    [503, 'Acme is not available'],
  ])('explains a %s, and recovers', async (status, title) => {
    const { backend, signal } = await render(PLUG, {
      loadError: await failure(
        status,
        [403, 503].includes(status) ? title : 'x',
      ),
    });
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(allControls()).toEqual([]);
    backend.loadError = undefined;
    await signal(stateOf('1'));
    expect(await findSwitch()).toBeInTheDocument();
  });

  describe('for a light', () => {
    it('sets what it supports, by keyboard', async () => {
      const { sent } = await render(LAMP);
      const slider = await screen.findByRole('slider', { name: 'Brightness' });
      await waitFor(() => expect(slider).toBeEnabled());
      act(() => slider.focus());
      await userEvent.keyboard('{ArrowRight}');
      expect(sent()).toEqual([{ light: { brightness: 61 } }]);
      expect(await findSwitch()).toBeChecked();
      const temperature = screen.getByRole('slider', {
        name: /White temperature/,
      });
      expect(temperature).toHaveAttribute('min', '2050');
      expect(temperature).toHaveAttribute('max', '6450');
      fireEvent.change(screen.getByLabelText('Color'), {
        target: { value: '#ff0000' },
      });
      expect(screen.getByText(/Showing a color/)).toBeInTheDocument();
      await waitFor(() =>
        expect(sent()[1]).toEqual({ light: { color: '#ff0000' } }),
      );
    });

    it('has color behind a button when compact', async () => {
      await render(LAMP, { props: { variant: 'compact' } });
      await userEvent.click(
        await screen.findByRole('button', { name: 'Color and white' }),
      );
      expect(button('Color and white')).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      expect(screen.getByLabelText('Color')).toBeInTheDocument();
      expect(screen.queryByText('Status')).not.toBeInTheDocument();
    });

    it('says that the lights of a group may differ', async () => {
      const group = device(LAMP.capabilities, {
        light: { on: true, brightness: 50 },
      });
      const { api } = await render(group, { spec: { type: 'light-group' } });
      expect(await screen.findByText(/Lights may differ/)).toBeInTheDocument();
      const color = screen.getByLabelText('Color');
      await waitFor(() => expect(color).toBeEnabled());
      api.changeDevice.mockResolvedValueOnce(group);
      fireEvent.change(color, { target: { value: '#ff0000' } });
      await waitFor(() => expect(api.changeDevice).toHaveBeenCalled());
      // The state doesn't have it, so it is what was last set.
      expect(color).toHaveValue('#ff0000');
      api.changeDevice.mockRejectedValueOnce(new Error('no'));
      fireEvent.change(color, { target: { value: '#00ff00' } });
      await screen.findByRole('alert');
      expect(color).toHaveValue('#ffffff');
    });

    it('is disabled if its entity protects it, and says so', async () => {
      await render(LAMP, {
        spec: { protected: true },
        denied: ['light.control'],
      });
      expect(await screen.findByText(/^Protected, so/)).toBeInTheDocument();
      allControls().forEach(each => expect(each).toBeDisabled());
      // Nobody can, so it isn't about this user.
      expect(screen.queryByText(READ_ONLY)).not.toBeInTheDocument();
    });
  });

  describe('for a switch', () => {
    it('switches an outlet, but not a protected one', async () => {
      const { sent } = await render(STRIP);
      const monitor = await findSwitch('Monitor');
      await waitFor(() => expect(monitor).toBeEnabled());
      expect(await findSwitch('Freezer')).toBeChecked();
      expect(await findSwitch('Freezer')).toBeDisabled();
      expect(screen.getAllByText(/^Protected/)).toHaveLength(1);
      await userEvent.click(monitor);
      expect(monitor).toBeChecked();
      expect(sent()).toEqual([{ switch: { on: true, outlet: 1 } }]);
    });

    it.each([
      ['off', PLUG],
      ['Monitor off, Freezer on', STRIP],
    ])(
      'says that an offline one was %s, without a switch',
      async (was, item) => {
        await render(offline(item));
        expect(
          await screen.findByText(`It was last known to be: ${was}.`),
        ).toBeInTheDocument();
        expect(screen.getAllByText('Offline')).toHaveLength(2);
        expect(screen.queryByRole('switch')).not.toBeInTheDocument();
      },
    );

    it('does not say what one is that never answered', async () => {
      await render(offline(device({ switch: {} }, {})));
      expect(
        await screen.findByText("Its state isn't known."),
      ).toBeInTheDocument();
      expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    });
  });

  describe('for a thermostat', () => {
    it('shows what it reports', async () => {
      await render(hall());
      expect(await screen.findByText('19.5 °C')).toBeInTheDocument();
      expect(screen.getByText('41% humidity · Heating now')).toBeVisible();
      expect(target('Heat to').getByText('20 °C')).toBeInTheDocument();
      expect(screen.queryByText('Cool to')).not.toBeInTheDocument();
      expect(await mode('Heat')).toBeChecked();
      expect(await findSwitch('Eco')).not.toBeChecked();
    });

    it('follows its unit, one degree at a time', async () => {
      const { sent } = await render(hall({}, { scale: 'fahrenheit' }));
      expect(await screen.findByText('67 °F')).toBeInTheDocument();
      await waitFor(() => expect(button('Heat to: higher')).toBeEnabled());
      await userEvent.click(button('Heat to: higher'));
      expect(target('Heat to').getByText('69 °F')).toBeInTheDocument();
      await waitFor(() => expect(sent()).toHaveLength(1), slow);
      expect((sent()[0] as any).thermostat.heatCelsius).toBeCloseTo(20.556, 3);
    });

    it('sends one command for several changes, by keyboard', async () => {
      const { sent } = await render(hall());
      const user = userEvent.setup();
      await screen.findByText('19.5 °C');
      await waitFor(() => expect(button('Heat to: lower')).toBeEnabled());
      act(() => button('Heat to: lower').focus());
      await user.tab();
      expect(button('Heat to: higher')).toHaveFocus();
      await user.keyboard('{Enter}{Enter}{Enter}');
      expect(sent()).toEqual([]);
      await user.tab();
      expect(await mode('Heat')).toHaveFocus();
      await user.tab();
      expect(await findSwitch('Eco')).toHaveFocus();
      await waitFor(
        () => expect(sent()).toEqual([{ thermostat: { heatCelsius: 21.5 } }]),
        slow,
      );
    });

    it('has two targets in heat and cool, which stay apart', async () => {
      await render(hall({ mode: 'heat-cool', coolCelsius: 21 }));
      expect(await mode('Heat and cool')).toBeChecked();
      await waitFor(() => expect(button('Heat to: higher')).toBeEnabled());
      await userEvent.click(button('Heat to: higher'));
      expect(button('Heat to: higher')).toBeDisabled();
      expect(button('Cool to: lower')).toBeDisabled();
      expect(button('Cool to: higher')).toBeEnabled();
    });

    it('stops at the limits', async () => {
      await render(hall({ heatCelsius: 9.9953 }, { scale: 'fahrenheit' }));
      expect(await screen.findByText('50 °F')).toBeInTheDocument();
      await waitFor(() => expect(button('Heat to: higher')).toBeEnabled());
      expect(button('Heat to: lower')).toBeDisabled();
    });

    it('waits for the temperature of a new mode', async () => {
      await render(hall());
      await waitFor(async () => expect(await mode('Cool')).toBeEnabled());
      await userEvent.click(await mode('Cool'));
      expect(await mode('Cool')).toBeChecked();
      expect(screen.getByText(/Waiting for the temperature/)).toBeVisible();
    });

    it.each([
      [
        { mode: 'off' as const, heatCelsius: undefined },
        'The thermostat is off.',
        ' Choose another mode to set a temperature.',
      ],
      [
        { eco: true },
        'Eco keeps its own temperatures.',
        ' Turn it off to set a temperature.',
      ],
    ])(
      'says why no temperature can be set for %j',
      async (state, why, advice) => {
        const { backend, signal } = await render(hall(state));
        expect(await screen.findByText(why + advice)).toBeVisible();
        // No advice that can't be followed.
        backend.item = offline(backend.item);
        await signal(stateOf('1'));
        expect(await screen.findByText(why)).toBeVisible();
      },
    );

    it('only has what it supports', async () => {
      await render(hall({}, { modes: ['heat', 'off'], eco: false }));
      expect(await screen.findAllByRole('radio')).toHaveLength(2);
      expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    });

    it('does not say what it is doing while it is offline', async () => {
      await render(offline(hall()));
      expect(await screen.findByText('41% humidity')).toBeInTheDocument();
      allControls().forEach(each => expect(each).toBeDisabled());
    });
  });

  describe('with several capabilities', () => {
    it('shows each, with its name', async () => {
      await render({
        ...hall({}, { scale: 'fahrenheit' }),
        capabilities: {
          ...hall({}, { scale: 'fahrenheit' }).capabilities,
          switch: {},
          sensor: { measures: ['temperature', 'humidity'] },
        },
        state: {
          ...hall().state!,
          ...PLUG.state!,
          sensor: { temperature: { value: 20, observedAt } },
        },
      });
      expect(
        await screen.findByRole('group', { name: 'Thermostat' }),
      ).toBeInTheDocument();
      expect(
        target('Switch').getByRole('switch', { name: 'On' }),
      ).toBeInTheDocument();
      const readings = target('Readings');
      // In the unit of the thermostat.
      expect(readings.getByText('68 °F')).toBeInTheDocument();
      expect(readings.getByText('No reading yet')).toBeInTheDocument();
    });

    it('says for each whether it can be controlled', async () => {
      await render(
        {
          ...LAMP,
          capabilities: { ...LAMP.capabilities, switch: {} },
          state: { ...LAMP.state!, ...PLUG.state! },
        },
        { denied: ['light.control'] },
      );
      expect(await screen.findAllByText(READ_ONLY)).toHaveLength(1);
      expect(target('Light').getByText(READ_ONLY)).toBeInTheDocument();
      expect(target('Light').getByRole('switch')).toBeDisabled();
      expect(target('Switch').getByRole('switch')).toBeEnabled();
    });

    it('leaves out what the backend does, as the user may not see it', async () => {
      await render({
        ...DOORBELL,
        capabilities: { camera: DOORBELL.capabilities!.camera },
        state: { reachable: true, camera: DOORBELL.state!.camera },
      });
      expect(await screen.findByText(/^Doorbell press/)).toBeInTheDocument();
      expect(screen.queryByText('Motion')).not.toBeInTheDocument();
    });
  });

  it.each([
    ['light', LAMP],
    ['switch', STRIP],
    ['thermostat', hall()],
  ])('has a %s that is read-only without permission', async (what, item) => {
    await render(item, { denied: [`${what}.control`] });
    expect(await screen.findByText(READ_ONLY)).toBeInTheDocument();
    expect(allControls().length).toBeGreaterThan(1);
    allControls().forEach(each => expect(each).toBeDisabled());
  });

  it('leaves it to a list to say that it is read-only', async () => {
    await render(PLUG, {
      denied: ['switch.control'],
      props: { variant: 'compact' },
    });
    expect(await findSwitch()).toBeDisabled();
    expect(screen.queryByText(READ_ONLY)).not.toBeInTheDocument();
  });

  describe('for a sensor', () => {
    const sensor = { measures: ['temperature', 'motion', 'contact'] as const };
    const item = device(
      { sensor: { measures: [...sensor.measures] } },
      {
        sensor: {
          temperature: { value: 20, observedAt },
          motion: { detected: false, lastDetectedAt: observedAt, observedAt },
          contact: { open: true, observedAt },
        },
      },
    );

    it('shows readings and when they are from, in the unit of the config', async () => {
      await render(item, { config: { temperatureUnit: 'fahrenheit' } });
      expect(await screen.findByText('68 °F')).toBeInTheDocument();
      expect(screen.getByText(/^None, last seen/)).toBeInTheDocument();
      expect(screen.getByText('Open')).toBeInTheDocument();
      expect(screen.getAllByText(/^Observed/)).toHaveLength(3);
    });

    it('keeps them while the backend is away', async () => {
      const { backend, signal } = await render(item);
      expect(await screen.findByText('20.0 °C')).toBeInTheDocument();
      backend.loadError = await failure(503, 'Acme is not available');
      await signal(stateOf('1'));
      expect(
        await screen.findByText('Acme is not available'),
      ).toBeInTheDocument();
      expect(screen.getByText('20.0 °C')).toBeInTheDocument();
      expect(screen.queryByText('Online')).not.toBeInTheDocument();
    });

    it('says which are stale, also while the backend is away', async () => {
      const [old, recent] = [72, 1].map(hours =>
        new Date(Date.now() - hours * 60 * 60_000).toISOString(),
      );
      const { backend, signal } = await render({
        ...item,
        staleAfterMs: 2 * 60 * 60_000,
        capabilities: { sensor: { measures: ['temperature', 'leak'] } },
        state: {
          reachable: true,
          sensor: {
            temperature: { value: 20, observedAt: recent },
            // Nobody knows whether it is still dry.
            leak: { detected: false, observedAt: old },
          },
        },
      });
      const valueOf = (term: string) =>
        screen.getByText(term).closest('dt')!.nextElementSibling;
      await screen.findByText('20.0 °C');
      expect(valueOf('Leak')).toHaveTextContent(
        'NoneStale, observed 3 days ago',
      );
      expect(valueOf('Temperature')).not.toHaveTextContent('Stale');
      backend.loadError = await failure(503, 'Acme is not available');
      await signal(stateOf('1'));
      await screen.findByText('Acme is not available');
      expect(valueOf('Leak')).toHaveTextContent('Stale');
    });

    it('says why there are only those from before', async () => {
      await render({
        ...offline(item),
        problem: { reason: 'unavailable', message: 'Acme is not available' },
      });
      expect(
        await screen.findByText('Acme is not available'),
      ).toBeInTheDocument();
      expect(screen.getByText('20.0 °C')).toBeInTheDocument();
    });
  });

  describe('for a camera', () => {
    let restore: () => void;
    beforeEach(() => {
      restore = installFakeWebRtc();
    });
    afterEach(() => restore());
    const press = async (name: string) =>
      userEvent.click(await screen.findByRole('button', { name }));

    it('gets a snapshot only when asked', async () => {
      const { api } = await render(DOORBELL);
      expect(await screen.findByText('Detected')).toBeInTheDocument();
      await screen.findByRole('button', { name: 'Show last snapshot' });
      expect(api.getSnapshot).not.toHaveBeenCalled();
      await press('Show last snapshot');
      expect(
        await screen.findByRole('img', {
          name: /^Snapshot of Thing from .*2026/,
        }),
      ).toHaveAttribute('src', 'data:image/jpeg;base64,AAAA');
      expect(api.getSnapshot.mock.calls).toEqual([[REF]]);
      api.getSnapshot.mockResolvedValueOnce({});
      await press('Look for a newer snapshot');
      expect(
        await screen.findByText(/The camera has no snapshot/),
      ).toBeInTheDocument();
    });

    it('plays live video until it is closed', async () => {
      const { api } = await render(DOORBELL);
      await press('Watch live');
      expect(
        screen.getByRole('dialog', { name: 'Thing, live' }),
      ).toBeInTheDocument();
      expect(screen.getByText(/uses the battery/)).toBeInTheDocument();
      const video = await screen.findByLabelText<HTMLVideoElement>(
        'Live video',
      );
      await waitFor(() =>
        expect(api.startLive.mock.calls).toEqual([[REF, { offer: 'offer' }]]),
      );
      fireEvent.playing(video);
      expect(video.muted).toBe(true);
      await press('Turn sound on');
      expect(video.muted).toBe(false);
      await userEvent.click(
        screen.getAllByRole('button', { name: 'Close' }).at(-1)!,
      );
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(api.endLive.mock.calls).toEqual([['live-1']]);
    });

    it('stops while the page is hidden', async () => {
      const { api } = await render(DOORBELL);
      await press('Watch live');
      fireEvent.playing(await screen.findByLabelText('Live video'));
      await waitFor(() => expect(api.startLive).toHaveBeenCalled());
      const hidden = jest
        .spyOn(document, 'hidden', 'get')
        .mockReturnValue(true);
      fireEvent(document, new Event('visibilitychange'));
      hidden.mockRestore();
      expect(
        await screen.findByText(/because the page was hidden/),
      ).toBeInTheDocument();
      expect(api.endLive).toHaveBeenCalledWith('live-1');
      await press('Watch again');
      await waitFor(() => expect(api.startLive).toHaveBeenCalledTimes(2));
    });

    it('says why there is no video', async () => {
      const { api } = await render(DOORBELL);
      api.startLive.mockRejectedValue(await failure(503, 'It is offline'));
      await press('Watch live');
      expect(await screen.findByText('It is offline')).toBeInTheDocument();
      restore();
      await press('Watch again');
      expect(await screen.findByText(/A firewall, a VPN/)).toBeInTheDocument();
    });

    it('has neither for those who may not see them, and says so', async () => {
      await render(DOORBELL, { denied: ['camera.view'] });
      expect(
        await screen.findByText(/not allowed to see snapshots/),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('has no live video if the camera has none', async () => {
      await render(device({ camera: { live: false } }, {}));
      await screen.findByRole('button', { name: 'Show last snapshot' });
      expect(screen.queryByRole('button', { name: 'Watch live' })).toBeNull();
    });

    it('says that it is offline, and tries again when asked', async () => {
      const { api } = await render(device({ camera: { live: false } }, {}));
      api.getSnapshot.mockRejectedValueOnce(
        await failure(503, 'The camera is offline'),
      );
      await press('Show last snapshot');
      expect(await screen.findByText('The camera is offline')).toBeVisible();
      // Unlike the state, nothing gets this again.
      expect(screen.getByText('Try again later.')).toBeVisible();
      expect(screen.queryByRole('img', { name: /Snapshot/ })).toBeNull();
      await press('Look for a newer snapshot');
      expect(
        await screen.findByRole('img', { name: /^Snapshot of Thing/ }),
      ).toBeVisible();
      expect(screen.queryByText('The camera is offline')).toBeNull();
    });

    it('works by keyboard, and forgets the image when it is left', async () => {
      const { api, leave, comeBack } = await render(DOORBELL);
      (
        await screen.findByRole('button', { name: 'Show last snapshot' })
      ).focus();
      await userEvent.keyboard('{Enter}');
      await screen.findByRole('img', { name: /^Snapshot/ });
      await leave();
      expect(document.body.innerHTML).not.toContain('AAAA');
      await comeBack();
      await screen.findByRole('button', { name: 'Show last snapshot' });
      expect(document.body.innerHTML).not.toContain('AAAA');
      expect(api.getSnapshot).toHaveBeenCalledTimes(1);
    });
  });

  describe('the health of a device', () => {
    it.each([
      ['Strong (-50 dBm)', -50],
      ['Fair (-70 dBm)', -70],
      ['Weak (-78 dBm)', -78],
    ])('has the signal as %s', async (text, signalDbm) => {
      const diagnostics = {
        signalDbm,
        batteryPercent: 80.4,
        firmware: '1.0.3',
        isTampered: true,
      };
      await render({ ...PLUG, state: { ...PLUG.state!, diagnostics } });
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(screen.getByText('Online')).toBeInTheDocument();
      expect(screen.getByText('80%')).toBeInTheDocument();
      expect(screen.getByText('1.0.3')).toBeInTheDocument();
      expect(screen.getByText(/opened or moved/)).toBeInTheDocument();
    });

    it.each([
      ['Door', 'door'],
      ['Window', 'window'],
      ['Garage door', 'garage-door'],
    ] as const)('says that it is mounted on a %s', async (text, mountedOn) => {
      const diagnostics = { mountedOn };
      await render({ ...PLUG, state: { ...PLUG.state!, diagnostics } });
      expect(await screen.findByText('Mounted on')).toBeInTheDocument();
      expect(screen.getByText(text)).toBeInTheDocument();
    });

    it.each([
      ['warns about', 1, '1 hour ago', true],
      ['only mentions', 48, '2 days ago', false],
    ])('%s tampering of %d hours ago', async (_, hours, text, isWarning) => {
      const tamperedAt = new Date(
        Date.now() - hours * 60 * 60_000,
      ).toISOString();
      const diagnostics = { isTampered: true, tamperedAt };
      await render({ ...PLUG, state: { ...PLUG.state!, diagnostics } });
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(screen.queryAllByText(/^Someone opened or moved/)).toHaveLength(
        isWarning ? 1 : 0,
      );
      expect(screen.queryAllByText('Last opened or moved')).toHaveLength(
        isWarning ? 0 : 1,
      );
    });

    it('is all there is of a bridge', async () => {
      await render(device({}, {}), { props: { variant: 'compact' } });
      expect(await screen.findByText('Online')).toBeInTheDocument();
    });
  });

  it('shows what is known already until it is loaded', async () => {
    const { api } = await render(PLUG, { props: { initial: LAMP } });
    expect(api.getDevice).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.queryByRole('slider')).not.toBeInTheDocument(),
    );
  });
});
