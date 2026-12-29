import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import {
  AuthorizePermissionRequest,
  AuthorizeResult,
} from '@backstage/plugin-permission-common';
import {
  kasaStateControlPermission,
  kasaStateReadPermission,
} from '@beverts312/backstage-plugin-kasa-common';
import { createKasaService } from '@beverts312/backstage-plugin-kasa-node';
import {
  FAKE_KASA,
  FakeKasa,
} from '@beverts312/backstage-plugin-kasa-node/testUtils';
import { KasaController } from './KasaController';

const { plug, dimmer, strip } = FAKE_KASA;
const alice = mockCredentials.user('user:default/alice');

describe('KasaController', () => {
  let fake: FakeKasa;
  let stop: () => void;
  let audit: any[];
  const logger = mockServices.logger.mock();

  beforeEach(async () => {
    jest.clearAllMocks();
    fake = await FakeKasa.start();
    audit = [];
  });
  afterEach(async () => {
    stop();
    await fake.close();
  });

  const commands = () =>
    Object.values(fake.devices).flatMap(device => device.commands);

  async function create(
    allowed = [kasaStateReadPermission, kasaStateControlPermission],
  ) {
    const kasa = createKasaService({
      config: new ConfigReader({}),
      logger,
    });
    stop = kasa.stop;
    kasa.setDevices(fake.sources);
    while (kasa.listDevices().filter(d => d.reachable).length < 4) {
      await new Promise(resolve => {
        setTimeout(resolve, 10);
      });
    }
    return new KasaController({
      auditor: mockServices.auditor.mock({
        createEvent: async ({ eventId, meta }: any) => ({
          success: async () => {
            audit.push({ eventId, ok: true, ...meta });
          },
          fail: async ({ error }: any) => {
            audit.push({
              eventId,
              ok: false,
              error: error.message,
              ...meta,
            });
          },
        }),
      }),
      auth: mockServices.auth(),
      kasa,
      logger,
      permissions: mockServices.permissions.mock({
        authorize: async (requests: AuthorizePermissionRequest[]) =>
          requests.map(({ permission }) => ({
            result: allowed.some(({ name }) => name === permission.name)
              ? AuthorizeResult.ALLOW
              : AuthorizeResult.DENY,
          })) as any,
      }),
    });
  }

  it('gives devices with their state, without an audit event', async () => {
    const controller = await create([kasaStateReadPermission]);
    const devices = await controller.list(alice);
    expect(devices).toHaveLength(6);
    expect(await controller.get(alice, dimmer)).toMatchObject({
      name: 'Dining room',
      on: false,
      brightness: 60,
      reachable: true,
    });
    expect(audit).toEqual([]);
  });

  it('needs permission to see devices', async () => {
    const controller = await create([kasaStateControlPermission]);
    const denied = {
      name: 'NotAllowedError',
      message: 'You are not allowed to see Kasa devices',
    };
    await expect(controller.list(alice)).rejects.toMatchObject(denied);
    await expect(controller.get(alice, plug)).rejects.toMatchObject(denied);
  });

  it('changes a device, and records who did what', async () => {
    const change = { brightness: 20 };
    expect(await (await create()).change(alice, dimmer, change)).toMatchObject({
      name: 'Dining room',
      on: true,
      brightness: 20,
    });
    expect(audit).toEqual([
      {
        eventId: 'state-change',
        ok: true,
        user: 'user:default/alice',
        entityRef: dimmer,
        change,
      },
    ]);
  });

  it.each([
    {
      why: 'the user may not',
      allowed: [kasaStateReadPermission],
      error: 'You are not allowed to control Kasa devices',
    },
    {
      why: 'it is not a user',
      credentials: mockCredentials.service('external:test'),
      error: 'Only users can control Kasa devices',
    },
    {
      why: 'nobody is signed in',
      credentials: mockCredentials.none(),
      error: 'Only users can control Kasa devices',
    },
    {
      why: 'the outlet is protected',
      entityRef: strip,
      change: { on: true, outlet: 3 },
      error: 'protected',
    },
    {
      why: 'an outlet of the strip is protected',
      entityRef: strip,
      error: 'protected',
    },
    {
      why: 'it has no brightness',
      change: { brightness: 5 },
      error: 'does not support brightness',
    },
  ])('records a change that fails as $why', async options => {
    const {
      allowed,
      credentials = alice,
      entityRef = plug,
      change = { on: true },
      error,
    } = options;
    const controller = await create(allowed);
    await expect(
      controller.change(credentials, entityRef, change),
    ).rejects.toThrow(error);
    expect(audit).toEqual([
      {
        eventId: 'state-change',
        ok: false,
        error: expect.stringContaining(error),
        entityRef,
        change,
        ...(credentials === alice && { user: 'user:default/alice' }),
      },
    ]);
    expect(commands()).toEqual([]);
  });

  it('keeps addresses out of what users are told', async () => {
    const controller = await create();
    await expect(controller.get(alice, 'resource:default/x')).rejects.toThrow(
      'There is no Kasa device',
    );
    fake.devices.plug.set({ online: false });
    await expect(
      controller.change(alice, plug, { on: true }),
    ).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
      message: "The Kasa device can't be reached",
    });
    expect(audit).toEqual([
      expect.objectContaining({
        ok: false,
        error: expect.stringContaining('127.0.0.1'),
      }),
    ]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('127.0.0.1'),
    );
  });
});
