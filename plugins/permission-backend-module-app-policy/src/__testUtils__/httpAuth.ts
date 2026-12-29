import {
  HttpAuthService,
  coreServices,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';

/**
 * The mock auth, except that a user always has a plugin acting for them, as with
 * real auth when one plugin calls another. The permission backend only gives
 * conditional decisions to plugins. See also packages/dev-backend/src/httpAuth.ts.
 */
export const httpAuth = createServiceFactory({
  service: coreServices.httpAuth,
  deps: { plugin: coreServices.pluginMetadata },
  factory({ plugin }): HttpAuthService {
    const mock = mockServices.httpAuth({ pluginId: plugin.getId() });
    return {
      async credentials(req, options) {
        const credentials: any = await mock.credentials(req, options);
        const { principal } = credentials;
        return principal.type === 'user'
          ? mockCredentials.user(principal.userEntityRef, {
              actor: { subject: 'plugin:test' },
            })
          : credentials;
      },
      issueUserCookie: (res, options) => mock.issueUserCookie(res, options),
    };
  },
});
