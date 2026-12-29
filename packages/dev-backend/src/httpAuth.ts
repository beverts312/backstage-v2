import {
  BackstageCredentials,
  BackstageUserPrincipal,
  coreServices,
  createServiceFactory,
  HttpAuthService,
} from '@backstage/backend-plugin-api';
import { mockServices } from '@backstage/backend-test-utils';
import { AuthenticationError, NotAllowedError } from '@backstage/errors';

const SERVICE_TOKEN_PREFIX = 'mock-service-token:';

/**
 * The user a plugin calls on behalf of, with the plugin as the actor, as
 * real auth gives it. The mock gives a plain user, which the permission
 * backend treats as a user calling it directly, refusing conditional
 * decisions, e.g. when the glossary asks which terms a user may read.
 */
export function onBehalfOf(
  header: string | undefined,
  pluginId: string,
): BackstageCredentials<BackstageUserPrincipal> | undefined {
  const token = header?.match(/^Bearer[ ]+(\S+)$/i)?.[1];
  if (!token?.startsWith(SERVICE_TOKEN_PREFIX)) {
    return undefined;
  }
  const { sub, target, obo } = JSON.parse(
    token.slice(SERVICE_TOKEN_PREFIX.length),
  ) as { sub?: string; target?: string; obo?: string };
  if (!obo) {
    return undefined;
  }
  if (target && target !== pluginId) {
    throw new AuthenticationError(
      `Invalid mock token target plugin ID, got '${target}' but expected '${pluginId}'`,
    );
  }
  return {
    $$type: '@backstage/BackstageCredentials',
    principal: {
      type: 'user',
      userEntityRef: obo,
      actor: { type: 'service', subject: sub ?? 'external:test-service' },
    },
  };
}

/**
 * The mock HTTP auth, except that on-behalf-of tokens keep their actor, and that
 * browsers send the user cookie to all routes, as with real auth. The mock's is only
 * for the route that sets it, so that images and videos would load without a user.
 */
export const devHttpAuthServiceFactory = createServiceFactory({
  service: coreServices.httpAuth,
  deps: { plugin: coreServices.pluginMetadata },
  factory({ plugin }): HttpAuthService {
    const pluginId = plugin.getId();
    const mock = mockServices.httpAuth({ pluginId });
    return {
      async credentials(req, options) {
        const credentials = onBehalfOf(req.headers.authorization, pluginId);
        if (!credentials) {
          return mock.credentials(req, options);
        }
        if (options?.allow && !(options.allow as string[]).includes('user')) {
          throw new NotAllowedError(
            `This endpoint does not allow 'user' credentials`,
          );
        }
        return credentials as any;
      },
      async issueUserCookie(res, options) {
        const issued = await mock.issueUserCookie(res, options);
        res.setHeader('Set-Cookie', `${res.getHeader('Set-Cookie')}; Path=/`);
        return issued;
      },
    };
  },
});
