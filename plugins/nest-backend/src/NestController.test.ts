import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import {
  AuthorizePermissionRequest,
  AuthorizeResult,
} from '@backstage/plugin-permission-common';
import {
  NestStateChange,
  nestStateControlPermission,
  nestStateReadPermission,
} from '@beverts312/backstage-plugin-nest-common';
import { createNestService } from '@beverts312/backstage-plugin-nest-node';
import {
  FAKE_NEST,
  FakeNest,
  RunningFakeNest,
} from '@beverts312/backstage-plugin-nest-node/testUtils';
import { NestController } from './NestController';

const { heatCool, heatOnly, offline, camera } = FAKE_NEST;
const alice = mockCredentials.user('user:default/alice');

describe('NestController', () => {
  let fake: FakeNest;
  let google: RunningFakeNest;
  let stop: () => void;
  let audit: any[];
  const logger = mockServices.logger.mock();

  beforeEach(async () => {
    jest.clearAllMocks();
    fake = new FakeNest({ rateLimit: false });
    google = await fake.listen();
    audit = [];
  });
  afterEach(async () => {
    stop();
    await google.close();
  });

  function create(
    allowed = [nestStateReadPermission, nestStateControlPermission],
    configured = true,
  ) {
    const { projectId, clientId, clientSecret, refreshToken } = FAKE_NEST;
    const nest = createNestService({
      config: new ConfigReader(
        configured
          ? {
              nest: {
                projectId,
                clientId,
                clientSecret,
                refreshToken,
                apiUrl: google.url,
              },
            }
          : {},
      ),
      logger,
    });
    stop = nest.stop;
    return new NestController({
      auditor: mockServices.auditor.mock({
        createEvent: async ({ eventId, meta }: any) => ({
          success: async (more: any) => {
            audit.push({ eventId, ok: true, ...meta, ...more?.meta });
          },
          fail: async ({ error }: any) => {
            audit.push({ eventId, ok: false, error: error.message, ...meta });
          },
        }),
      }),
      auth: mockServices.auth(),
      logger,
      nest,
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

  it('gives thermostats with their state, without an audit event', async () => {
    const controller = create([nestStateReadPermission]);
    expect(await controller.list(alice)).toMatchObject({
      configured: true,
      items: [
        { deviceId: heatCool, state: { mode: 'heat-cool' } },
        { deviceId: heatOnly, state: { mode: 'heat' } },
        { deviceId: offline, state: { reachable: false } },
      ],
    });
    expect(await controller.get(alice, heatOnly)).toMatchObject({
      name: 'Upstairs',
      state: { temperatureCelsius: 20.5, heatCelsius: 20 },
    });
    await expect(controller.get(alice, camera)).rejects.toMatchObject({
      name: 'NotFoundError',
    });
    expect(audit).toEqual([]);
  });

  it('has nothing without an account', async () => {
    expect(await create(undefined, false).list(alice)).toEqual({
      configured: false,
      items: [],
    });
  });

  it('needs permission to see thermostats', async () => {
    const controller = create([nestStateControlPermission]);
    const denied = {
      name: 'NotAllowedError',
      message: 'You are not allowed to see Nest thermostats',
    };
    await expect(controller.list(alice)).rejects.toMatchObject(denied);
    await expect(controller.get(alice, heatOnly)).rejects.toMatchObject(denied);
  });

  it('changes a thermostat, and records who did what', async () => {
    const change: NestStateChange = { mode: 'heat', heatCelsius: 21 };
    expect(await create().change(alice, heatCool, change)).toMatchObject({
      name: 'Living room',
      state: change,
    });
    expect(audit).toEqual([
      {
        eventId: 'state-change',
        ok: true,
        user: 'user:default/alice',
        deviceId: heatCool,
        name: 'Living room',
        change,
      },
    ]);
  });

  it.each([
    {
      why: 'the user may not',
      allowed: [nestStateReadPermission],
      error: 'You are not allowed to control Nest thermostats',
    },
    {
      why: 'it is not a user',
      credentials: mockCredentials.service('external:test'),
      error: 'Only users can control Nest thermostats',
    },
    {
      why: 'nobody is signed in',
      credentials: mockCredentials.none(),
      error: 'Only users can control Nest thermostats',
    },
    {
      why: 'it is not a thermostat',
      deviceId: camera,
      error: `Nest has no thermostat '${camera}'`,
    },
    {
      why: 'it is too warm',
      change: { heatCelsius: 35 },
      error: '30',
    },
    {
      why: 'the thermostat is offline',
      deviceId: offline,
      change: { mode: 'heat' as const },
      error: 'offline',
    },
  ])('records a change that fails as $why', async options => {
    const {
      allowed,
      credentials = alice,
      deviceId = heatOnly,
      change = { heatCelsius: 22 },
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
        ...(credentials === alice && { user: 'user:default/alice' }),
      },
    ]);
    expect(fake.commands).toEqual([]);
  });

  it('only tells the log and the audit trail why Nest is not available', async () => {
    const controller = create();
    fake.revokeSignIn();
    const unavailable = {
      name: 'ServiceUnavailableError',
      message: 'Nest is not available',
    };
    await expect(controller.list(alice)).rejects.toMatchObject(unavailable);
    await expect(controller.get(alice, heatOnly)).rejects.toMatchObject(
      unavailable,
    );
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Could not use Nest: '),
    );
    await expect(
      controller.change(alice, heatOnly, { heatCelsius: 22 }),
    ).rejects.toMatchObject(unavailable);
    expect(audit).toEqual([
      expect.objectContaining({
        ok: false,
        error: expect.stringContaining('Could not use Nest: '),
      }),
    ]);
  });
});
