import { mockCredentials } from '@backstage/backend-test-utils';
import { ThermostatMode } from '@beverts312/backstage-plugin-smart-home-common';
import {
  createFakeProvider,
  startSmartHome,
} from './__testUtils__/startSmartHome';

const lamp = {
  device: {
    type: 'light' as const,
    capabilities: { light: { brightness: true, color: false } },
  },
  state: { reachable: true, light: { on: false } },
};
const plug = {
  device: { type: 'plug' as const, capabilities: { switch: {} } },
  state: { reachable: true, switch: { on: false, protected: false } },
};
const thermostatIn = (mode?: ThermostatMode) => ({
  device: {
    type: 'thermostat' as const,
    capabilities: {
      thermostat: {
        scale: 'fahrenheit' as const,
        modes: ['heat', 'cool', 'heat-cool', 'off'] as ThermostatMode[],
        eco: true,
        limits: { minCelsius: 10, maxCelsius: 30 },
      },
    },
  },
  state: { reachable: true, thermostat: { ...(mode && { mode }) } },
});

describe('smart home actions', () => {
  async function start() {
    const nest = createFakeProvider('nest', {
      heat: thermostatIn('heat'),
      cool: thermostatIn('cool'),
      both: thermostatIn('heat-cool'),
      off: thermostatIn('off'),
      unknown: thermostatIn(),
    });
    const hue = createFakeProvider('hue', { lamp });
    const govee = createFakeProvider('govee', { lamp });
    const kasa = createFakeProvider('kasa', { plug });
    const all = [hue, govee, kasa, nest];
    const context = await startSmartHome({
      entities: [
        ...all.flatMap(({ entities }) => entities),
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Resource',
          metadata: { name: 'nas' },
        },
      ],
      providers: all.map(({ provider }) => provider),
    });
    const invoke = async (name: string, input: any, user = 'admin') =>
      (
        await context.actions.invoke({
          id: `test:${name}`,
          input,
          credentials: mockCredentials.user(`user:default/${user}`),
        })
      ).output as any;
    return { ...context, govee, hue, invoke, kasa, nest };
  }

  it('only runs get-state in a dry run', async () => {
    const { actions } = await start();
    const list = (await actions.list()).actions;
    // The scaffolder dry-runs what is read-only and not destructive.
    expect(list.map(({ name, attributes }) => [name, attributes])).toEqual([
      ['get-state', { readOnly: true, destructive: false, idempotent: true }],
      ['set-state', { readOnly: false, destructive: true, idempotent: true }],
    ]);
  });

  it('gets the state of devices of several vendors', async () => {
    const { invoke } = await start();
    expect(
      await invoke(
        'get-state',
        { targets: ['hue-lamp', 'device:kasa-plug', 'hue-lamp'] },
        'guest',
      ),
    ).toEqual({
      results: [
        { target: 'device:default/hue-lamp', name: 'lamp', state: lamp.state },
        { target: 'device:default/kasa-plug', name: 'plug', state: plug.state },
      ],
    });
  });

  it('changes lights of two vendors at once, with an event for each', async () => {
    const { audit, invoke } = await start();
    const { results } = await invoke('set-state', {
      targets: ['hue-lamp', 'govee-lamp'],
      light: { brightness: 30 },
    });
    expect(results.map((each: any) => each.state.light)).toEqual(
      Array(2).fill({ on: true, brightness: 30 }),
    );
    expect(
      audit.map(({ entityRef, ok, user }) => [entityRef, ok, user]).sort(),
    ).toEqual([
      ['device:default/govee-lamp', true, 'user:default/admin'],
      ['device:default/hue-lamp', true, 'user:default/admin'],
    ]);
  });

  it('says which did work if some fail', async () => {
    const { hue, invoke } = await start();
    await expect(
      invoke('set-state', {
        targets: ['hue-lamp', 'kasa-plug'],
        light: { on: true },
      }),
    ).rejects.toThrow(
      "device:default/kasa-plug: 'device:default/kasa-plug' has no light to control; These did work: device:default/hue-lamp",
    );
    hue.getStates.mockRejectedValueOnce(new Error('10.0.0.1'));
    await expect(
      invoke('get-state', { targets: ['hue-lamp', 'govee-lamp'] }),
    ).rejects.toThrow(
      'device:default/hue-lamp: Fake hue is not available; These did work: device:default/govee-lamp',
    );
  });

  it.each([
    ['nothing to change', { targets: ['hue-lamp'] }],
    [
      'two changes',
      { targets: ['hue-lamp'], light: { on: true }, switch: { on: true } },
    ],
    [
      'an outlet of several',
      { targets: ['hue-lamp', 'kasa-plug'], switch: { on: true, outlet: 1 } },
    ],
    ['an unknown entity', { targets: ['hue-lamp', 'x'], light: { on: true } }],
    [
      'another kind',
      { targets: ['hue-lamp', 'resource:nas'], light: { on: true } },
    ],
    ['no entity ref', { targets: ['a:b:c:d', ''], light: { on: true } }],
  ])('changes nothing with %s', async (_, input) => {
    const { audit, invoke } = await start();
    await expect(invoke('set-state', input)).rejects.toThrow();
    expect(audit).toEqual([]);
  });

  describe('with a temperature', () => {
    const targets = ['nest-heat', 'nest-cool'];

    it('heats or cools to it, by the mode of each', async () => {
      const { invoke, nest } = await start();
      const { results } = await invoke('set-state', {
        targets,
        thermostat: { temperature: 68, unit: 'fahrenheit' },
      });
      expect(jest.mocked(nest.provider.setState).mock.calls).toEqual([
        ['heat', { thermostat: { heatCelsius: 20 } }],
        ['cool', { thermostat: { coolCelsius: 20 } }],
      ]);
      expect(results[0]).toEqual({
        target: 'device:default/nest-heat',
        name: 'heat',
        displayUnit: 'fahrenheit',
        state: {
          reachable: true,
          thermostat: { mode: 'heat', heatCelsius: 20 },
        },
      });
    });

    it('uses the mode that is set with it, without asking', async () => {
      const { invoke, nest } = await start();
      await invoke('set-state', {
        targets: ['nest-off'],
        thermostat: {
          eco: false,
          mode: 'cool',
          temperature: 24,
          unit: 'celsius',
        },
      });
      expect(nest.getStates).not.toHaveBeenCalled();
      expect(nest.provider.setState).toHaveBeenCalledWith('off', {
        thermostat: { eco: false, mode: 'cool', coolCelsius: 24 },
      });
    });

    it('sets both for one that heats and cools', async () => {
      const { invoke, nest } = await start();
      await invoke('set-state', {
        targets: ['nest-both'],
        thermostat: { heat: 50, cool: 77, unit: 'fahrenheit' },
      });
      expect(nest.provider.setState).toHaveBeenCalledWith('both', {
        thermostat: { heatCelsius: 10, coolCelsius: 25 },
      });
    });

    it.each([
      ['both', /both heats and cools\. Set heat and cool/],
      ['off', /off is off\. Set a mode too/],
      ['unknown', /mode of unknown is not known/],
    ])('says what to do for one whose mode is %s', async (name, message) => {
      const { invoke, nest } = await start();
      await expect(
        invoke('set-state', {
          targets: [`nest-${name}`],
          thermostat: { temperature: 20, unit: 'celsius' },
        }),
      ).rejects.toThrow(message);
      expect(nest.provider.setState).not.toHaveBeenCalled();
    });

    it.each([
      [{ temperature: 20 }, 'Set unit to celsius or fahrenheit'],
      [{ temperature: 20, heat: 19, unit: 'celsius' }, /but not both/],
      [{ heat: 25, cool: 20, unit: 'celsius' }, 'cool must be higher'],
      [{ unit: 'celsius' }, 'Nothing to change'],
    ])('refuses %j before it changes any', async (thermostat, message) => {
      const { invoke, nest } = await start();
      await expect(
        invoke('set-state', { targets, thermostat }),
      ).rejects.toThrow(message);
      expect(nest.provider.setState).not.toHaveBeenCalled();
    });
  });

  it('refuses those who may not', async () => {
    const { audit, invoke, kasa } = await start();
    await expect(
      invoke(
        'set-state',
        { targets: ['kasa-plug'], switch: { on: true } },
        'guest',
      ),
    ).rejects.toThrow(/not allowed to control the switch/);
    expect(audit).toMatchObject([{ ok: false, user: 'user:default/guest' }]);
    expect(kasa.provider.setState).not.toHaveBeenCalled();
  });
});
