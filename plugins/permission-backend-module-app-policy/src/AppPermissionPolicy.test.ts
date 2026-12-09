import { ConfigReader } from '@backstage/config';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import {
  AuthorizeResult,
  createPermission,
} from '@backstage/plugin-permission-common';
import { PolicyQueryUser } from '@backstage/plugin-permission-node';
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
