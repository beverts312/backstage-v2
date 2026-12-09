import {
  coreServices,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import { RELATION_MEMBER_OF } from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';

/**
 * User info from the catalog: a user owns what they and their groups own,
 * as with a real sign-in resolver. The mock user info only gives the user,
 * so group rules, such as `glossary.admins`, would never apply.
 */
export const catalogUserInfoServiceFactory = createServiceFactory({
  service: coreServices.userInfo,
  deps: { auth: coreServices.auth, catalog: catalogServiceRef },
  factory({ auth, catalog }) {
    return {
      async getUserInfo(credentials) {
        const { principal } = credentials as {
          principal: { type: string; userEntityRef?: string };
        };
        if (principal.type !== 'user' || !principal.userEntityRef) {
          throw new InputError(
            `User info not available for principal type '${principal.type}'`,
          );
        }
        const userEntityRef = principal.userEntityRef;
        const user = await catalog.getEntityByRef(userEntityRef, {
          credentials: await auth.getOwnServiceCredentials(),
        });
        const groups = (user?.relations ?? [])
          .filter(relation => relation.type === RELATION_MEMBER_OF)
          .map(relation => relation.targetRef);
        return {
          userEntityRef,
          ownershipEntityRefs: [userEntityRef, ...groups],
        };
      },
    };
  },
});
