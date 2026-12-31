import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import {
  applyDeviceChange,
  DEVICE_CAPABILITIES,
  DeviceChange,
  DeviceDescription,
  DeviceState,
  normalizeDeviceChange,
} from '@beverts312/backstage-plugin-smart-home-common';
import {
  DeviceProvider,
  DeviceProviderEvent,
  DeviceProviderStatus,
  smartHomeExtensionPoint,
} from '@beverts312/backstage-plugin-smart-home-node';
import express from 'express';

interface FakeDevice extends Omit<DeviceDescription, 'deviceId'> {
  /** Without one, the provider doesn't know it. */
  state?: DeviceState;
}

/** A gray picture, of a night without anyone at the door. */
const PICTURE = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9"><rect width="16" height="9" fill="#555"/><circle cx="12" cy="2" r="1" fill="#ddd"/></svg>',
);

/** A vendor whose devices are in memory. */
export class FakeSmartHomeProvider implements DeviceProvider {
  readonly id: string;
  readonly title: string;
  private readonly status: DeviceProviderStatus;
  private readonly devices: Map<string, FakeDevice>;
  private readonly listeners = new Set<(event: DeviceProviderEvent) => void>();

  readonly camera = {
    getSnapshot: async () => ({
      data: PICTURE,
      contentType: 'image/svg+xml',
      takenAt: new Date(),
    }),
  };

  constructor(options: {
    id: string;
    title: string;
    status?: DeviceProviderStatus;
    devices: Record<string, FakeDevice>;
  }) {
    this.id = options.id;
    this.title = options.title;
    this.status = options.status ?? 'ok';
    this.devices = new Map(Object.entries(options.devices));
  }

  getStatus() {
    return this.status;
  }

  async listDevices(): Promise<DeviceDescription[]> {
    return [...this.devices].map(([deviceId, { state: _, ...device }]) => ({
      ...device,
      deviceId,
    }));
  }

  async getStates(deviceIds: string[]) {
    return new Map(
      deviceIds.flatMap((id): [string, DeviceState][] => {
        const state = this.devices.get(id)?.state;
        return state ? [[id, state]] : [];
      }),
    );
  }

  async setState(deviceId: string, change: DeviceChange): Promise<DeviceState> {
    const state = this.devices.get(deviceId)?.state;
    if (!state?.reachable) {
      throw new InputError(`'${deviceId}' can't be reached`);
    }
    return this.update(deviceId, applyDeviceChange(state, change));
  }

  subscribe(listener: (event: DeviceProviderEvent) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  has(deviceId: string) {
    return this.devices.get(deviceId)?.state !== undefined;
  }

  /** Whether it can be reached, as if someone pulled its plug. */
  setReachable(deviceId: string, reachable: boolean): DeviceState {
    return this.update(deviceId, {
      ...this.devices.get(deviceId)!.state,
      reachable,
    });
  }

  private update(deviceId: string, state: DeviceState): DeviceState {
    const device = this.devices.get(deviceId)!;
    this.devices.set(deviceId, { ...device, state });
    const capabilities = DEVICE_CAPABILITIES.filter(
      each => device.capabilities[each],
    );
    for (const listener of this.listeners) {
      listener({ type: 'state', deviceIds: [deviceId], capabilities });
    }
    return state;
  }
}

/** The vendors of the devices in examples/smart-home.yaml, by the ID there. */
export function createExampleProviders(): FakeSmartHomeProvider[] {
  const observedAt = new Date().toISOString();
  return [
    new FakeSmartHomeProvider({
      id: 'example',
      title: 'Example',
      devices: {
        lamp: {
          name: 'Floor lamp',
          type: 'light',
          model: 'Glow 2',
          capabilities: {
            light: {
              brightness: true,
              color: true,
              temperature: { min: 2000, max: 6500 },
            },
          },
          state: {
            reachable: true,
            light: { on: true, brightness: 60, temperature: 2700 },
          },
        },
        strip: {
          name: 'Media strip',
          type: 'power-strip',
          capabilities: { switch: {} },
          state: {
            reachable: true,
            switch: {
              on: true,
              protected: false,
              outlets: [
                { outlet: 1, name: 'Projector', on: false, protected: false },
                { outlet: 2, name: 'Router', on: true, protected: false },
              ],
            },
            diagnostics: { signalDbm: -58, firmware: '1.4.0' },
          },
        },
        thermostat: {
          name: 'Den thermostat',
          type: 'thermostat',
          capabilities: {
            thermostat: {
              scale: 'celsius',
              modes: ['heat', 'cool', 'heat-cool', 'off'],
              eco: true,
              limits: { minCelsius: 9, maxCelsius: 32 },
            },
            sensor: { measures: ['temperature', 'humidity'] },
          },
          state: {
            reachable: true,
            thermostat: {
              temperatureCelsius: 19.5,
              humidityPercent: 44,
              mode: 'heat',
              eco: false,
              hvac: 'heating',
              heatCelsius: 21,
            },
            sensor: {
              temperature: { value: 19.5, observedAt },
              humidity: { value: 44, observedAt },
            },
          },
        },
        doorbell: {
          name: 'Cabin doorbell',
          type: 'doorbell',
          capabilities: {
            sensor: { measures: ['motion'] },
            camera: { live: false, hasBattery: true },
          },
          state: {
            reachable: true,
            sensor: {
              motion: {
                detected: false,
                lastDetectedAt: observedAt,
                observedAt,
              },
            },
            camera: { lastEvent: { kind: 'ding', at: observedAt } },
            diagnostics: { batteryPercent: 82 },
          },
        },
        bridge: {
          name: 'Example bridge',
          type: 'bridge',
          capabilities: {},
          state: { reachable: true },
        },
      },
    }),
    new FakeSmartHomeProvider({
      id: 'sample',
      title: 'Sample',
      status: 'partial',
      devices: {
        'heater-plug': {
          name: 'Heater plug',
          type: 'plug',
          capabilities: { switch: {} },
          state: { reachable: false, switch: { on: true, protected: false } },
        },
        'string-lights': {
          name: 'String lights',
          type: 'light',
          roomHint: 'Porch',
          capabilities: {
            light: { brightness: true, color: false },
          },
        },
        'reading-light': {
          name: 'Reading light',
          type: 'light',
          roomHint: 'sleeping loft',
          capabilities: { light: { brightness: false, color: false } },
          state: { reachable: true, light: { on: false } },
        },
        fan: {
          name: 'Fan',
          type: 'plug',
          // No place is called that.
          roomHint: 'Upstairs',
          capabilities: { switch: {} },
          state: { reachable: true, switch: { on: false, protected: false } },
        },
      },
    }),
  ];
}

/** Lets requests change the devices, as if at the wall. */
export function createSmartHomeFixturesRouter(
  providers: FakeSmartHomeProvider[],
): express.Router {
  const router = express.Router();
  router.patch('/:provider/:deviceId', express.json(), async (req, res) => {
    const { deviceId } = req.params;
    const provider = providers.find(({ id }) => id === req.params.provider);
    if (!provider?.has(deviceId)) {
      res.status(404).json({ error: 'There is no such fake device' });
      return;
    }
    try {
      const { reachable } = req.body;
      res.json(
        typeof reachable === 'boolean'
          ? provider.setReachable(deviceId, reachable)
          : await provider.setState(deviceId, normalizeDeviceChange(req.body)),
      );
    } catch (error) {
      res.status(400).json({ error: (error as Error).message });
    }
  });
  return router;
}

/**
 * Fake devices of two made-up vendors for the smart home plugin, with every capability.
 * They can be changed at `/fixtures/smart-home`.
 */
export const smartHomeFixturesModule = createBackendModule({
  pluginId: 'smart-home',
  moduleId: 'fixtures',
  register(reg) {
    reg.registerInit({
      deps: {
        rootHttpRouter: coreServices.rootHttpRouter,
        smartHome: smartHomeExtensionPoint,
      },
      async init({ rootHttpRouter, smartHome }) {
        const providers = createExampleProviders();
        providers.forEach(provider => smartHome.addProvider(provider));
        rootHttpRouter.use(
          '/fixtures/smart-home',
          createSmartHomeFixturesRouter(providers),
        );
      },
    });
  },
});
