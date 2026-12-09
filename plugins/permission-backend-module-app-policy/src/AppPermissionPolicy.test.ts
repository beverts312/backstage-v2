import { ConfigReader } from '@backstage/config';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import {
  AuthorizeResult,
  createPermission,
} from '@backstage/plugin-permission-common';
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

function createPolicy(config: object = {}) {
  return new AppPermissionPolicy(
    new ConfigReader(config),
    userInfoFor(alice, admin),
  );
}

const other = createPermission({
  name: 'catalog.entity.delete',
  attributes: { action: 'delete' },
});
const pagesUpdate = createPermission({
  name: 'pages.page.update',
  attributes: { action: 'update' },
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

  it('allows pages permissions until their rules exist', async () => {
    const policy = createPolicy({ pages: { admins: [ADMINS] } });
    for (const user of [alice, admin, undefined]) {
      await expect(
        policy.handle({ permission: pagesUpdate }, user),
      ).resolves.toEqual({ result: AuthorizeResult.ALLOW });
    }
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
