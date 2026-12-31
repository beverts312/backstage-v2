import { ConfigReader } from '@backstage/config';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import {
  AuthorizeResult,
  Permission,
  createPermission,
} from '@backstage/plugin-permission-common';
import { unprocessedEntitiesPermissions } from '@backstage/plugin-catalog-unprocessed-entities-common';
import { devToolsPermissions } from '@backstage/plugin-devtools-common';
import {
  devToolsTaskSchedulerCreatePermission,
  devToolsTaskSchedulerReadPermission,
} from '@backstage/plugin-devtools-common/alpha';
import { PolicyQueryUser } from '@backstage/plugin-permission-node';
import {
  calendarEventCreatePermission,
  calendarEventDeletePermission,
  calendarEventReadPermission,
  calendarEventUpdatePermission,
} from '@beverts312/backstage-plugin-calendar-common';
import {
  glossaryChangeRequestCreatePermission,
  glossaryChangeRequestReviewPermission,
  glossaryTermCreatePermission,
  glossaryTermDeletePermission,
  glossaryTermReadPermission,
  glossaryTermUpdatePermission,
} from '@beverts312/backstage-plugin-glossary-common';
import {
  goveePermissions,
  goveeStateControlPermission,
  goveeStateReadPermission,
} from '@beverts312/backstage-plugin-govee-common';
import {
  huePermissions,
  hueStateControlPermission,
  hueStateReadPermission,
} from '@beverts312/backstage-plugin-hue-common';
import {
  kasaPermissions,
  kasaStateControlPermission,
  kasaStateReadPermission,
} from '@beverts312/backstage-plugin-kasa-common';
import {
  nestPermissions,
  nestStateControlPermission,
  nestStateReadPermission,
} from '@beverts312/backstage-plugin-nest-common';
import {
  pagesPageCreatePermission,
  pagesPageDeletePermission,
  pagesPageManageAccessPermission,
  pagesPagePublishPermission,
  pagesPageReadPermission,
  pagesPageUpdatePermission,
} from '@beverts312/backstage-plugin-pages-common';
import { placesPlacementWritePermission } from '@beverts312/backstage-plugin-places-common';
import {
  securityExemptionApprovePermission,
  securityExemptionRequestPermission,
  securityFindingReadPermission,
  securityPermissions,
  securityPolicyManagePermission,
  securityPolicyReadPermission,
  securityReportCreatePermission,
} from '@beverts312/backstage-plugin-security-common';
import {
  storagePermissions,
  storageUsageReadPermission,
} from '@beverts312/backstage-plugin-storage-common';
import {
  temporalNamespaceReadPermission,
  temporalPermissions,
  temporalScheduleControlPermission,
  temporalScheduleReadPermission,
  temporalWorkflowPayloadReadPermission,
  temporalWorkflowReadPermission,
} from '@beverts312/backstage-plugin-temporal-common';
import {
  ubiquitiClientImportDirectPermission,
  ubiquitiClientImportPermission,
  ubiquitiClientReadPermission,
  ubiquitiDeviceReadPermission,
  ubiquitiEntityAssociatePermission,
  ubiquitiPermissions,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { ringPermissions } from '@beverts312/backstage-plugin-ring-common';
import { sensorsPermissions } from '@beverts312/backstage-plugin-sensors-common';
import { smartHomePermissions } from '@beverts312/backstage-plugin-smart-home-common';
import { AppPermissionPolicy } from './AppPermissionPolicy';

const ADMINS = 'group:default/admins';

/** A user who owns through their own ref and the given groups. */
function policyUser(
  userEntityRef: string,
  groups: string[] = [],
): PolicyQueryUser {
  return {
    credentials: mockCredentials.user(userEntityRef),
    info: { userEntityRef, ownershipEntityRefs: [userEntityRef, ...groups] },
  };
}

/** A userInfo service that reads ownership from the `policyUser` info. */
function userInfoFor(...users: PolicyQueryUser[]) {
  return mockServices.userInfo.mock({
    getUserInfo: async credentials => {
      const principal = credentials.principal as { userEntityRef: string };
      const user = users.find(
        u => u.info.userEntityRef === principal.userEntityRef,
      );
      return user!.info;
    },
  });
}

const alice = policyUser('user:default/alice');
const admin = policyUser('user:default/root', [ADMINS]);
const teamMember = policyUser('user:default/bob', ['group:default/team-a']);

function createPolicy(config: object = {}) {
  return new AppPermissionPolicy(
    new ConfigReader(config),
    userInfoFor(alice, admin, teamMember),
  );
}

const other = createPermission({
  name: 'example.thing.delete',
  attributes: { action: 'delete' },
});

describe('AppPermissionPolicy', () => {
  it('allows permissions of plugins without rules', async () => {
    const policy = createPolicy();
    await expect(policy.handle({ permission: other }, alice)).resolves.toEqual({
      result: AuthorizeResult.ALLOW,
    });
    await expect(policy.handle({ permission: other })).resolves.toEqual({
      result: AuthorizeResult.ALLOW,
    });
  });
});

describe('glossary rules', () => {
  const policy = createPolicy({ glossary: { admins: [ADMINS] } });
  const ownerOnly = [
    glossaryTermUpdatePermission,
    glossaryTermDeletePermission,
    glossaryChangeRequestReviewPermission,
  ];

  it('lets everyone read terms', async () => {
    for (const user of [alice, admin, undefined]) {
      await expect(
        policy.handle({ permission: glossaryTermReadPermission }, user),
      ).resolves.toEqual({ result: AuthorizeResult.ALLOW });
    }
  });

  it('lets signed-in users propose changes', async () => {
    const permission = glossaryChangeRequestCreatePermission;
    await expect(policy.handle({ permission }, alice)).resolves.toEqual({
      result: AuthorizeResult.ALLOW,
    });
    await expect(policy.handle({ permission })).resolves.toEqual({
      result: AuthorizeResult.DENY,
    });
  });

  it('limits changes and reviews to owners of the term', async () => {
    for (const permission of ownerOnly) {
      await expect(policy.handle({ permission }, alice)).resolves.toEqual({
        result: AuthorizeResult.CONDITIONAL,
        pluginId: 'glossary',
        resourceType: 'glossary-term',
        conditions: {
          rule: 'IS_TERM_OWNER',
          resourceType: 'glossary-term',
          params: { claims: ['user:default/alice'] },
        },
      });
      await expect(policy.handle({ permission })).resolves.toEqual({
        result: AuthorizeResult.DENY,
      });
    }
  });

  it('lets only admins create terms directly', async () => {
    const permission = glossaryTermCreatePermission;
    await expect(policy.handle({ permission }, admin)).resolves.toEqual({
      result: AuthorizeResult.ALLOW,
    });
    await expect(policy.handle({ permission }, alice)).resolves.toEqual({
      result: AuthorizeResult.DENY,
    });
    await expect(policy.handle({ permission })).resolves.toEqual({
      result: AuthorizeResult.DENY,
    });
  });

  it('lets admins change and review any term', async () => {
    for (const permission of ownerOnly) {
      await expect(policy.handle({ permission }, admin)).resolves.toEqual({
        result: AuthorizeResult.ALLOW,
      });
    }
  });

  it('has no admins without config', async () => {
    const unconfigured = createPolicy();
    await expect(
      unconfigured.handle({ permission: glossaryTermCreatePermission }, admin),
    ).resolves.toEqual({ result: AuthorizeResult.DENY });
    await expect(
      unconfigured.handle({ permission: glossaryTermUpdatePermission }, admin),
    ).resolves.toMatchObject({ result: AuthorizeResult.CONDITIONAL });
  });

  describe('calendar', () => {
    const writes = [
      calendarEventCreatePermission,
      calendarEventUpdatePermission,
      calendarEventDeletePermission,
    ];
    const bob = policyUser('user:default/bob');
    const policyWithBob = (config: object) =>
      new AppPermissionPolicy(
        new ConfigReader(config),
        userInfoFor(alice, admin, bob),
      );

    it('lets signed-in users read events, but not anonymous callers', async () => {
      const calendar = createPolicy({ calendar: { admins: [ADMINS] } });
      await expect(
        calendar.handle({ permission: calendarEventReadPermission }, alice),
      ).resolves.toEqual({ result: AuthorizeResult.ALLOW });
      await expect(
        calendar.handle({ permission: calendarEventReadPermission }),
      ).resolves.toEqual({ result: AuthorizeResult.DENY });
    });

    it('lets only calendar admins write', async () => {
      const calendar = createPolicy({ calendar: { admins: [ADMINS] } });
      for (const permission of writes) {
        await expect(calendar.handle({ permission }, admin)).resolves.toEqual({
          result: AuthorizeResult.ALLOW,
        });
        await expect(calendar.handle({ permission }, alice)).resolves.toEqual({
          result: AuthorizeResult.DENY,
        });
        await expect(calendar.handle({ permission })).resolves.toEqual({
          result: AuthorizeResult.DENY,
        });
      }
    });

    it('accepts users as well as groups in calendar.admins', async () => {
      const calendar = policyWithBob({
        calendar: { admins: ['User:default/Bob'] },
      });
      await expect(
        calendar.handle({ permission: calendarEventCreatePermission }, bob),
      ).resolves.toEqual({ result: AuthorizeResult.ALLOW });
      await expect(
        calendar.handle({ permission: calendarEventCreatePermission }, admin),
      ).resolves.toEqual({ result: AuthorizeResult.DENY });
    });

    it('denies writes when calendar.admins is empty', async () => {
      const calendar = createPolicy();
      for (const user of [alice, admin]) {
        await expect(
          calendar.handle({ permission: calendarEventUpdatePermission }, user),
        ).resolves.toEqual({ result: AuthorizeResult.DENY });
      }
    });

    it('is separate from the glossary admins', async () => {
      const calendar = createPolicy({ glossary: { admins: [ADMINS] } });
      await expect(
        calendar.handle({ permission: calendarEventDeletePermission }, admin),
      ).resolves.toEqual({ result: AuthorizeResult.DENY });
    });
  });
});

describe.each([
  {
    plugin: 'hue',
    read: hueStateReadPermission,
    control: hueStateControlPermission,
    all: huePermissions,
    otherPlugin: 'govee',
  },
  {
    plugin: 'govee',
    read: goveeStateReadPermission,
    control: goveeStateControlPermission,
    all: goveePermissions,
    otherPlugin: 'hue',
  },
  {
    plugin: 'nest',
    read: nestStateReadPermission,
    control: nestStateControlPermission,
    all: nestPermissions,
    otherPlugin: 'govee',
  },
  {
    plugin: 'kasa',
    read: kasaStateReadPermission,
    control: kasaStateControlPermission,
    all: kasaPermissions,
    otherPlugin: 'nest',
  },
])('$plugin rules', ({ plugin, read, control, all, otherPlugin }) => {
  const ALLOW = { result: AuthorizeResult.ALLOW };
  const DENY = { result: AuthorizeResult.DENY };
  const policy = createPolicy({ [plugin]: { admins: [ADMINS] } });

  it('lets signed-in users read, but not anonymous callers', async () => {
    const permission = read;
    await expect(policy.handle({ permission }, alice)).resolves.toEqual(ALLOW);
    await expect(policy.handle({ permission }, admin)).resolves.toEqual(ALLOW);
    await expect(policy.handle({ permission })).resolves.toEqual(DENY);
  });

  it('lets only its admins control devices', async () => {
    const permission = control;
    await expect(policy.handle({ permission }, admin)).resolves.toEqual(ALLOW);
    await expect(policy.handle({ permission }, alice)).resolves.toEqual(DENY);
    await expect(policy.handle({ permission })).resolves.toEqual(DENY);
  });

  it.each([
    ['nothing is configured', {}],
    ['its admins are empty', { [plugin]: { admins: [] } }],
    ['only other plugins have admins', { [otherPlugin]: { admins: [ADMINS] } }],
  ])('lets nobody control devices when %s', async (_, config) => {
    const permission = control;
    for (const user of [alice, admin, undefined]) {
      await expect(
        createPolicy(config).handle({ permission }, user),
      ).resolves.toEqual(DENY);
    }
  });

  it('has a rule for every permission', async () => {
    for (const permission of all) {
      await expect(policy.handle({ permission })).resolves.toEqual(DENY);
    }
  });
});

describe('security rules', () => {
  const READERS = 'group:default/security-readers';
  const reader = policyUser('user:default/carol', [READERS]);
  const createSecurityPolicy = (config: object) =>
    new AppPermissionPolicy(
      new ConfigReader(config),
      userInfoFor(alice, admin, teamMember, reader),
    );
  const policy = createSecurityPolicy({
    security: { readers: [READERS], admins: [ADMINS] },
  });
  const allow = { result: AuthorizeResult.ALLOW };
  const deny = { result: AuthorizeResult.DENY };
  const ifOwnedBy = (user: PolicyQueryUser) => ({
    result: AuthorizeResult.CONDITIONAL,
    pluginId: 'security',
    resourceType: 'security-entity',
    conditions: {
      resourceType: 'security-entity',
      rule: 'IS_ENTITY_OWNER',
      params: { claims: user.info.ownershipEntityRefs },
    },
  });

  it('denies everything without a user', async () => {
    for (const permission of securityPermissions) {
      await expect(policy.handle({ permission })).resolves.toEqual(deny);
    }
  });

  it('lets any signed-in user read policies', async () => {
    const permission = securityPolicyReadPermission;
    for (const user of [alice, reader, admin]) {
      await expect(policy.handle({ permission }, user)).resolves.toEqual(allow);
    }
  });

  it('lets readers and admins see every finding, and others those of entities they own', async () => {
    const permission = securityFindingReadPermission;
    await expect(policy.handle({ permission }, reader)).resolves.toEqual(allow);
    await expect(policy.handle({ permission }, admin)).resolves.toEqual(allow);
    await expect(policy.handle({ permission }, teamMember)).resolves.toEqual(
      ifOwnedBy(teamMember),
    );
  });

  it('lets admins request any exemption, and others for entities they own', async () => {
    const permission = securityExemptionRequestPermission;
    await expect(policy.handle({ permission }, admin)).resolves.toEqual(allow);
    for (const user of [teamMember, reader]) {
      await expect(policy.handle({ permission }, user)).resolves.toEqual(
        ifOwnedBy(user),
      );
    }
  });

  it.each([securityExemptionApprovePermission, securityPolicyManagePermission])(
    'lets only admins use $name',
    async permission => {
      await expect(policy.handle({ permission }, admin)).resolves.toEqual(
        allow,
      );
      for (const user of [alice, teamMember, reader]) {
        await expect(policy.handle({ permission }, user)).resolves.toEqual(
          deny,
        );
      }
    },
  );

  it('lets no user post reports, not even an admin', async () => {
    const permission = securityReportCreatePermission;
    for (const user of [alice, teamMember, reader, admin]) {
      await expect(policy.handle({ permission }, user)).resolves.toEqual(deny);
    }
  });

  it('has no readers or admins without config, so only owners see findings', async () => {
    const byDefault = createSecurityPolicy({});
    for (const user of [alice, teamMember, reader, admin]) {
      await expect(
        byDefault.handle({ permission: securityFindingReadPermission }, user),
      ).resolves.toEqual(ifOwnedBy(user));
      await expect(
        byDefault.handle({ permission: securityPolicyManagePermission }, user),
      ).resolves.toEqual(deny);
    }
  });
});

describe('devtools rules', () => {
  const { ALLOW, DENY } = AuthorizeResult;
  const decide = async (permission: Permission, config: object) => {
    const policy = createPolicy(config);
    const decisions = await Promise.all(
      [admin, alice, undefined].map(user =>
        policy.handle({ permission }, user),
      ),
    );
    return decisions.map(({ result }) => result);
  };

  it.each([
    ...devToolsPermissions,
    devToolsTaskSchedulerReadPermission,
    devToolsTaskSchedulerCreatePermission,
  ])('lets only admins use $name', async permission => {
    expect(
      await decide(permission, { devTools: { admins: [ADMINS] } }),
    ).toEqual([ALLOW, DENY, DENY]);
    expect(await decide(permission, {})).toEqual([DENY, DENY, DENY]);
  });

  it.each(Object.values(unprocessedEntitiesPermissions))(
    'takes access to all contacts and media to use $name',
    async permission => {
      const contacts = { admins: [ADMINS] };
      const media = { admins: [ADMINS] };
      const devTools = { admins: [ADMINS] };
      expect(await decide(permission, { contacts, media })).toEqual([
        ALLOW,
        DENY,
        DENY,
      ]);
      for (const config of [{ devTools }, { contacts }, { media }]) {
        expect(await decide(permission, config)).toEqual([DENY, DENY, DENY]);
      }
    },
  );
});

describe('temporal rules', () => {
  const READERS = 'group:default/team-a';
  const { ALLOW, DENY } = AuthorizeResult;
  const policy = createPolicy({
    temporal: { readers: [READERS], admins: [ADMINS] },
  });
  /** The decisions for an admin, a reader, another user and no user. */
  const decide = async (
    permission: (typeof temporalPermissions)[number],
    appPolicy = policy,
  ) => {
    const decisions = await Promise.all(
      [admin, teamMember, alice, undefined].map(user =>
        appPolicy.handle({ permission }, user),
      ),
    );
    return decisions.map(({ result }) => result);
  };

  it.each([
    temporalNamespaceReadPermission,
    temporalWorkflowReadPermission,
    temporalScheduleReadPermission,
  ])('lets readers and admins use $name', async permission => {
    expect(await decide(permission)).toEqual([ALLOW, ALLOW, DENY, DENY]);
  });

  it.each([
    temporalWorkflowPayloadReadPermission,
    temporalScheduleControlPermission,
  ])('lets only admins use $name', async permission => {
    expect(await decide(permission)).toEqual([ALLOW, DENY, DENY, DENY]);
  });

  it.each([
    ['nothing is configured', {}],
    ['only other plugins have admins', { hue: { admins: [ADMINS, READERS] } }],
  ])('denies everyone everything when %s', async (_, config) => {
    for (const permission of temporalPermissions) {
      expect(await decide(permission, createPolicy(config))).toEqual([
        DENY,
        DENY,
        DENY,
        DENY,
      ]);
    }
  });
});

describe('ubiquiti rules', () => {
  const READERS = 'group:default/team-a';
  const { ALLOW, DENY } = AuthorizeResult;
  const policy = createPolicy({
    ubiquiti: { readers: [READERS], admins: [ADMINS] },
  });
  const decide = async (
    permission: (typeof ubiquitiPermissions)[number],
    appPolicy = policy,
  ) => {
    const [ofAdmin, ofReader, ofOther, ofNobody] = await Promise.all(
      [admin, teamMember, alice, undefined].map(user =>
        appPolicy.handle({ permission }, user),
      ),
    );
    return {
      admin: ofAdmin.result,
      reader: ofReader.result,
      other: ofOther.result,
      nobody: ofNobody.result,
    };
  };

  it.each([ubiquitiDeviceReadPermission, ubiquitiClientReadPermission])(
    'lets readers and admins use $name',
    async permission => {
      expect(await decide(permission)).toEqual({
        admin: ALLOW, // though not listed as a reader
        reader: ALLOW,
        other: DENY,
        nobody: DENY,
      });
    },
  );

  it.each([
    ubiquitiClientImportPermission,
    ubiquitiClientImportDirectPermission,
    ubiquitiEntityAssociatePermission,
  ])('lets only admins use $name', async permission => {
    expect(await decide(permission)).toEqual({
      admin: ALLOW,
      reader: DENY,
      other: DENY,
      nobody: DENY,
    });
  });

  it.each([
    ['nothing is configured', {}],
    ['both lists are empty', { ubiquiti: { readers: [], admins: [] } }],
    ['only other plugins have admins', { hue: { admins: [ADMINS, READERS] } }],
  ])('denies everyone everything when %s', async (_, config) => {
    for (const permission of ubiquitiPermissions) {
      expect(await decide(permission, createPolicy(config))).toEqual({
        admin: DENY,
        reader: DENY,
        other: DENY,
        nobody: DENY,
      });
    }
  });
});

describe('sensors rules', () => {
  const READERS = 'group:default/team-a';
  const { ALLOW, DENY } = AuthorizeResult;
  const decide = async (config: object) =>
    Promise.all(
      [admin, teamMember, alice, undefined].flatMap(user =>
        sensorsPermissions.map(
          async permission =>
            (await createPolicy(config).handle({ permission }, user)).result,
        ),
      ),
    );

  it('lets admins and readers see readings, and nobody else', async () => {
    expect(
      await decide({ sensors: { readers: [READERS], admins: [ADMINS] } }),
    ).toEqual([ALLOW, ALLOW, DENY, DENY]);
  });

  it.each([
    ['nothing is configured', {}],
    ['both lists are empty', { sensors: { readers: [], admins: [] } }],
    ['only other plugins have admins', { hue: { admins: [ADMINS, READERS] } }],
  ])('denies everyone when %s', async (_, config) => {
    expect(await decide(config)).toEqual([DENY, DENY, DENY, DENY]);
  });
});

describe('smart home rules', () => {
  const TEAM = 'group:default/team-a';
  const { ALLOW, DENY } = AuthorizeResult;
  const later = createPermission({
    name: 'smart-home.lock.open',
    attributes: {},
  });
  const everyone = [
    'smart-home.light.read',
    'smart-home.switch.read',
    'smart-home.thermostat.read',
  ];
  /** What a user may do. */
  const getAllowed = async (config: object, user?: PolicyQueryUser) => {
    const policy = createPolicy(config);
    const names = [];
    for (const permission of [...smartHomePermissions, later]) {
      const { result } = await policy.handle({ permission }, user);
      expect([ALLOW, DENY]).toContain(result);
      if (result === ALLOW) {
        names.push(permission.name);
      }
    }
    return names;
  };

  it.each([
    ['light', 'controllers', 'smart-home.light.control'],
    ['switch', 'controllers', 'smart-home.switch.control'],
    ['thermostat', 'controllers', 'smart-home.thermostat.control'],
    ['sensor', 'readers', 'smart-home.sensor.read'],
    ['camera', 'readers', 'smart-home.camera.read'],
    ['camera', 'viewers', 'smart-home.camera.view'],
  ])('gives %s %s only %s', async (capability, role, name) => {
    const config = {
      smartHome: {
        admins: [ADMINS],
        access: { [capability]: { [role]: [TEAM] } },
      },
    };
    expect(await getAllowed(config, admin)).toEqual(
      smartHomePermissions.map(permission => permission.name),
    );
    expect((await getAllowed(config, teamMember)).sort()).toEqual(
      [...everyone, name].sort(),
    );
    expect(await getAllowed(config, alice)).toEqual(everyone);
    expect(await getAllowed(config)).toEqual([]);
  });

  it.each([
    ['nothing is configured', {}],
    [
      'every list is empty',
      {
        smartHome: {
          admins: [],
          access: {
            light: { controllers: [] },
            switch: { controllers: [] },
            thermostat: { controllers: [] },
            sensor: { readers: [] },
            camera: { readers: [], viewers: [] },
          },
        },
      },
    ],
    [
      "only the vendors' plugins have admins and readers",
      {
        hue: { admins: [ADMINS, TEAM] },
        ring: { admins: [ADMINS], readers: [TEAM] },
        sensors: { admins: [ADMINS], readers: [TEAM] },
      },
    ],
  ])('only shows what everyone may see when %s', async (_, config) => {
    for (const user of [admin, teamMember, alice]) {
      expect(await getAllowed(config, user)).toEqual(everyone);
    }
    expect(await getAllowed(config)).toEqual([]);
  });
});

describe('ring rules', () => {
  const READERS = 'group:default/team-a';
  const { ALLOW, DENY } = AuthorizeResult;
  const later = createPermission({ name: 'ring.siren.sound', attributes: {} });
  /** For each user, what they may do. */
  const decide = async (config: object) => {
    const allowed = async (user?: PolicyQueryUser) => {
      const names = [];
      for (const permission of [...ringPermissions, later]) {
        const policy = createPolicy(config);
        const { result } = await policy.handle({ permission }, user);
        expect([ALLOW, DENY]).toContain(result);
        if (result === ALLOW) {
          names.push(permission.name);
        }
      }
      return names;
    };
    return {
      admin: await allowed(admin),
      reader: await allowed(teamMember),
      other: await allowed(alice),
      nobody: await allowed(),
    };
  };

  it('lets admins do all, and readers see events', async () => {
    expect(
      await decide({ ring: { readers: [READERS], admins: [ADMINS] } }),
    ).toEqual({
      admin: [
        'ring.event.read',
        'ring.media.read',
        'ring.recording.export',
        'ring.account.manage',
      ],
      reader: ['ring.event.read'],
      other: [],
      nobody: [],
    });
  });

  it.each([
    ['nothing is configured', {}],
    ['both lists are empty', { ring: { readers: [], admins: [] } }],
    [
      'only other plugins have admins and readers',
      { sensors: { admins: [ADMINS], readers: [READERS] } },
    ],
  ])('denies everyone when %s', async (_, config) => {
    expect(await decide(config)).toEqual({
      admin: [],
      reader: [],
      other: [],
      nobody: [],
    });
  });
});

describe('storage rules', () => {
  const { ALLOW, DENY } = AuthorizeResult;
  const objectPermissions = storagePermissions.filter(
    p => p !== storageUsageReadPermission,
  );

  it('lets everyone who is signed in see the size of buckets', async () => {
    const policy = createPolicy({});
    const request = { permission: storageUsageReadPermission };
    expect((await policy.handle(request, alice)).result).toBe(ALLOW);
    expect((await policy.handle(request, undefined)).result).toBe(DENY);
  });

  /** The decisions for a user in the admin group, two other users and no user. */
  const decide = async (config: object) =>
    Promise.all(
      [admin, teamMember, alice, undefined].map(async user => {
        const results = await Promise.all(
          objectPermissions.map(async permission => {
            const policy = createPolicy(config);
            return (await policy.handle({ permission }, user)).result;
          }),
        );
        // Everyone may do all or nothing, so more than one is a mistake.
        return [...new Set(results)].join(' and ');
      }),
    );

  it('lets users in global.storage.admin do everything, by group or themselves', async () => {
    expect(await decide({ global: { storage: { admin: [ADMINS] } } })).toEqual([
      ALLOW,
      DENY,
      DENY,
      DENY,
    ]);
    expect(
      await decide({
        global: { storage: { admin: ['user:default/alice', ADMINS] } },
      }),
    ).toEqual([ALLOW, DENY, ALLOW, DENY]);
  });

  it.each([
    ['nothing is configured', {}],
    ['the list is empty', { global: { storage: { admin: [] } } }],
    ['only another setting has admins', { storage: { admins: [ADMINS] } }],
  ])('denies everyone when %s', async (_, config) => {
    expect(await decide(config)).toEqual([DENY, DENY, DENY, DENY]);
  });
});

describe('pages rules', () => {
  const policy = createPolicy({ pages: { admins: [ADMINS] } });
  const memberClaims = ['user:default/bob', 'group:default/team-a'];

  /** A pages condition as the policy sends it. */
  const condition = (rule: string, params?: object) => ({
    rule,
    resourceType: 'pages-page',
    ...(params ? { params } : {}),
  });
  const conditional = (conditions: object) => ({
    result: AuthorizeResult.CONDITIONAL,
    pluginId: 'pages',
    resourceType: 'pages-page',
    conditions,
  });
  const ownedOrGranted = (minRole: string) =>
    conditional({
      anyOf: [
        condition('IS_OWNER', { claims: memberClaims }),
        condition('IS_ENTITY_OWNER', { claims: memberClaims }),
        condition('HAS_GRANT', { claims: memberClaims, minRole }),
      ],
    });

  it('lets owners, entity owners, viewers and anyone for published public pages read', async () => {
    await expect(
      policy.handle({ permission: pagesPageReadPermission }, teamMember),
    ).resolves.toEqual(
      conditional({
        anyOf: [
          condition('IS_OWNER', { claims: memberClaims }),
          condition('IS_ENTITY_OWNER', { claims: memberClaims }),
          condition('HAS_GRANT', { claims: memberClaims, minRole: 'viewer' }),
          { allOf: [condition('IS_PUBLISHED'), condition('IS_PUBLIC')] },
        ],
      }),
    );
  });

  it('lets owners, entity owners and editors update', async () => {
    await expect(
      policy.handle({ permission: pagesPageUpdatePermission }, teamMember),
    ).resolves.toEqual(ownedOrGranted('editor'));
  });

  it('lets owners, entity owners and page admins publish, delete and manage access', async () => {
    for (const permission of [
      pagesPagePublishPermission,
      pagesPageDeletePermission,
      pagesPageManageAccessPermission,
    ]) {
      await expect(policy.handle({ permission }, teamMember)).resolves.toEqual(
        ownedOrGranted('admin'),
      );
    }
  });

  it('lets any signed-in user create pages', async () => {
    const permission = pagesPageCreatePermission;
    for (const user of [alice, teamMember]) {
      await expect(policy.handle({ permission }, user)).resolves.toEqual({
        result: AuthorizeResult.ALLOW,
      });
    }
    await expect(policy.handle({ permission })).resolves.toEqual({
      result: AuthorizeResult.DENY,
    });
  });

  it('lets services read pages but not change them', async () => {
    await expect(
      policy.handle({ permission: pagesPageReadPermission }),
    ).resolves.toEqual({ result: AuthorizeResult.ALLOW });
    for (const permission of [
      pagesPageCreatePermission,
      pagesPageUpdatePermission,
      pagesPagePublishPermission,
      pagesPageDeletePermission,
      pagesPageManageAccessPermission,
    ]) {
      await expect(policy.handle({ permission })).resolves.toEqual({
        result: AuthorizeResult.DENY,
      });
    }
  });

  it('lets members of pages.admins do anything', async () => {
    for (const permission of [
      pagesPageCreatePermission,
      pagesPageReadPermission,
      pagesPageUpdatePermission,
      pagesPagePublishPermission,
      pagesPageDeletePermission,
      pagesPageManageAccessPermission,
    ]) {
      await expect(policy.handle({ permission }, admin)).resolves.toEqual({
        result: AuthorizeResult.ALLOW,
      });
    }
  });

  it('does not treat admins of other plugins as page admins', async () => {
    const glossaryOnly = createPolicy({ glossary: { admins: [ADMINS] } });
    await expect(
      glossaryOnly.handle({ permission: pagesPageUpdatePermission }, admin),
    ).resolves.toMatchObject({ result: AuthorizeResult.CONDITIONAL });
  });

  it('denies unknown pages permissions', async () => {
    const unknown = createPermission({
      name: 'pages.page.archive',
      attributes: { action: 'update' },
    });
    await expect(
      policy.handle({ permission: unknown }, teamMember),
    ).resolves.toEqual({
      result: AuthorizeResult.DENY,
    });
  });
});

describe('places rules', () => {
  const permission = placesPlacementWritePermission;

  it('lets only admins say where something is', async () => {
    const policy = createPolicy({ places: { admins: [ADMINS] } });
    await expect(policy.handle({ permission }, admin)).resolves.toEqual({
      result: AuthorizeResult.ALLOW,
    });
    for (const user of [alice, undefined]) {
      await expect(policy.handle({ permission }, user)).resolves.toEqual({
        result: AuthorizeResult.DENY,
      });
    }
    await expect(
      createPolicy({ nest: { admins: [ADMINS] } }).handle(
        { permission },
        admin,
      ),
    ).resolves.toEqual({ result: AuthorizeResult.DENY });
  });
});
