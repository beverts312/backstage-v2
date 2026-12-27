import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import {
  AuthorizePermissionRequest,
  AuthorizeResult,
} from '@backstage/plugin-permission-common';
import {
  goveeStateControlPermission,
  goveeStateReadPermission,
} from '@beverts312/backstage-plugin-govee-common';
import { createGoveeService } from '@beverts312/backstage-plugin-govee-node';
import {
  FAKE_GOVEE,
  FakeGovee,
  RunningFakeGovee,
} from '@beverts312/backstage-plugin-govee-node/testUtils';
import { GoveeController } from './GoveeController';

const { colorLight, offlineLight } = FAKE_GOVEE;
const alice = mockCredentials.user('user:default/alice');

describe('GoveeController', () => {
  let fake: FakeGovee;
  let cloud: RunningFakeGovee;
  let stop: () => void;
  let audit: any[];
  const logger = mockServices.logger.mock();

  beforeEach(async () => {
    jest.clearAllMocks();
    fake = new FakeGovee({ rateLimit: false });
    cloud = await fake.listen();
    audit = [];
  });
  afterEach(async () => {
    stop();
    await cloud.close();
  });

  function create(
    allowed = [goveeStateReadPermission, goveeStateControlPermission],
  ) {
    const govee = createGoveeService({
      config: new ConfigReader({
        govee: { apiKey: FAKE_GOVEE.apiKey, apiUrl: cloud.url },
      }),
      logger,
    });
    stop = govee.stop;
    return new GoveeController({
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
      govee,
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

  it('gets a light, without an audit event', async () => {
    expect(
      await create([goveeStateReadPermission]).get(alice, colorLight),
    ).toMatchObject({
      name: 'TV backlight',
      state: { on: true, brightness: 50, color: '#ff0000' },
    });
    expect(audit).toEqual([]);
  });

  it('needs permission to see a light', async () => {
    await expect(
      create([goveeStateControlPermission]).get(alice, colorLight),
    ).rejects.toMatchObject({
      name: 'NotAllowedError',
      message: 'You are not allowed to see Govee lights',
    });
  });

  it('changes a light, and records who did what', async () => {
    const change = { brightness: 20, color: '#0000ff' };
    expect(await create().change(alice, colorLight, change)).toMatchObject({
      name: 'TV backlight',
      state: { on: true, ...change },
    });
    expect(audit).toEqual([
      {
        eventId: 'state-change',
        ok: true,
        user: 'user:default/alice',
        deviceId: colorLight,
        name: 'TV backlight',
        change,
      },
    ]);
  });

  it.each([
    {
      why: 'the user may not',
      allowed: [goveeStateReadPermission],
      error: 'You are not allowed to control Govee lights',
    },
    {
      why: 'it is not a user',
      credentials: mockCredentials.service('external:test'),
      error: 'Only users can control Govee lights',
    },
    {
      why: 'there is no such light',
      deviceId: 'nope',
      error: "Govee has no light 'nope'",
    },
    {
      why: 'the light has no power',
      deviceId: offlineLight,
      error: 'Govee refused the change: Device is offline',
    },
  ])('records a change that fails as $why', async options => {
    const { allowed, credentials = alice, deviceId = colorLight } = options;
    await expect(
      create(allowed).change(credentials, deviceId, { on: false }),
    ).rejects.toThrow(options.error);
    expect(audit).toEqual([
      {
        eventId: 'state-change',
        ok: false,
        error: options.error,
        deviceId,
        change: { on: false },
        ...(credentials === alice && { user: 'user:default/alice' }),
      },
    ]);
    expect(fake.commands).toEqual([]);
  });

  it('only tells the log and the audit trail why Govee is not available', async () => {
    const controller = create();
    await cloud.close();
    const unavailable = {
      name: 'ServiceUnavailableError',
      message: 'Govee is not available',
    };
    await expect(controller.get(alice, colorLight)).rejects.toMatchObject(
      unavailable,
    );
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("Could not use Govee's cloud"),
    );
    await expect(
      controller.change(alice, colorLight, { on: false }),
    ).rejects.toMatchObject(unavailable);
    expect(audit).toEqual([
      expect.objectContaining({
        ok: false,
        error: expect.stringContaining("Could not use Govee's cloud"),
      }),
    ]);
  });
});
