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

const { plug, dimmer, strip, outlets } = FAKE_KASA;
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

  function create(
    allowed = [kasaStateReadPermission, kasaStateControlPermission],
  ) {
    const kasa = createKasaService({
      config: new ConfigReader({ kasa: fake.config }),
      logger,
    });
    stop = kasa.stop;
    return new KasaController({
      auditor: mockServices.auditor.mock({
        createEvent: async ({ eventId, meta }: any) => ({
          success: async (more: any) => {
            audit.push({ eventId, ok: true, ...meta, ...more?.meta });
          },
          fail: async ({ error, meta: more }: any) => {
            audit.push({
              eventId,
              ok: false,
              error: error.message,
              ...meta,
              ...more,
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
    const controller = create([kasaStateReadPermission]);
    const devices = await controller.list(alice);
    expect(devices).toHaveLength(7);
    expect(await controller.get(alice, dimmer)).toMatchObject({
      name: 'Dining room',
      state: { on: false, brightness: 60, reachable: true },
    });
    expect(audit).toEqual([]);
  });

  it('needs permission to see devices', async () => {
    const controller = create([kasaStateControlPermission]);
    const denied = {
      name: 'NotAllowedError',
      message: 'You are not allowed to see Kasa devices',
    };
    await expect(controller.list(alice)).rejects.toMatchObject(denied);
    await expect(controller.get(alice, plug)).rejects.toMatchObject(denied);
  });

  it('changes a device, and records who did what', async () => {
    const change = { brightness: 20 };
    expect(await create().change(alice, dimmer, change)).toMatchObject({
      name: 'Dining room',
      state: { on: true, brightness: 20 },
    });
    expect(audit).toEqual([
      {
        eventId: 'state-change',
        ok: true,
        user: 'user:default/alice',
        deviceId: dimmer,
        name: 'Dining room',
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
      deviceId: outlets[2],
      name: 'Freezer',
      error: 'protected',
    },
    {
      why: 'an outlet of the strip is protected',
      deviceId: strip,
      name: 'Desk strip',
      error: 'protected',
    },
    {
      why: 'it has no brightness',
      change: { brightness: 5 },
      name: 'Coffee machine',
      error: 'does not support brightness',
    },
  ])('records a change that fails as $why', async options => {
    const {
      allowed,
      credentials = alice,
      deviceId = plug,
      change = { on: true },
      name,
      error,
    } = options;
    await expect(
      create(allowed).change(credentials, deviceId, change),
    ).rejects.toThrow(error);
    expect(audit).toEqual([
      {
        eventId: 'state-change',
        ok: false,
        error: expect.stringContaining(error),
        deviceId,
        change,
        ...(name && { name }),
        ...(credentials === alice && { user: 'user:default/alice' }),
      },
    ]);
    expect(commands()).toEqual([]);
  });

  it('keeps addresses out of what users are told', async () => {
    const controller = create();
    await controller.list(alice);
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
        name: 'Coffee machine',
        error: expect.stringContaining('127.0.0.1'),
      }),
    ]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('127.0.0.1'),
    );
  });
});
