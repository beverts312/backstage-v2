import { Config } from '@backstage/config';
import { UserInfoService } from '@backstage/backend-plugin-api';
import {
  AuthorizeResult,
  PolicyDecision,
} from '@backstage/plugin-permission-common';
import {
  PermissionPolicy,
  PolicyQuery,
  PolicyQueryUser,
} from '@backstage/plugin-permission-node';
import { calendarPolicy } from './calendarPolicy';
import { glossaryPolicy } from './glossaryPolicy';

/** Decides one plugin's permissions. */
type PluginPolicy = (
  request: PolicyQuery,
  context: PolicyContext,
) => Promise<PolicyDecision>;

/** What a plugin's policy knows about the caller. */
export interface PolicyContext {
  /** The user, if a user made the request. */
  user?: PolicyQueryUser;
  /** The entity refs the user owns through, or empty for no user. */
  ownershipEntityRefs(): Promise<string[]>;
  /** Whether the user is in one of the groups in `<plugin>.admins`. */
  isAdmin(plugin: string): Promise<boolean>;
}

/**
 * The app's permission policy. Each plugin with rules has a handler, found
 * by the first part of the permission name; any other permission is allowed.
 *
 * @public
 */
export class AppPermissionPolicy implements PermissionPolicy {
  private readonly admins: Map<string, string[]>;
  private readonly plugins: Record<string, PluginPolicy> = {
    // TODO(#6): enforce the Pages rules once pages-backend registers them.
    // Until then everyone is allowed, and `pages.admins` changes nothing.
    pages: async () => ({ result: AuthorizeResult.ALLOW }),
    glossary: glossaryPolicy,
    calendar: calendarPolicy,
  };

  constructor(config: Config, private readonly userInfo: UserInfoService) {
    this.admins = new Map(
      ['pages', 'glossary', 'calendar'].map(plugin => [
        plugin,
        config.getOptionalStringArray(`${plugin}.admins`) ?? [],
      ]),
    );
  }

  async handle(
    request: PolicyQuery,
    user?: PolicyQueryUser,
  ): Promise<PolicyDecision> {
    const plugin = request.permission.name.split('.')[0];
    const handler = this.plugins[plugin];
    if (!handler) {
      return { result: AuthorizeResult.ALLOW };
    }
    return handler(request, this.context(user));
  }

  private context(user?: PolicyQueryUser): PolicyContext {
    let refs: Promise<string[]> | undefined;
    const ownershipEntityRefs = () => {
      if (!user) {
        return Promise.resolve([]);
      }
      refs ??= this.userInfo
        .getUserInfo(user.credentials)
        .then(info => info.ownershipEntityRefs);
      return refs;
    };
    return {
      user,
      ownershipEntityRefs,
      isAdmin: async plugin => {
        const groups = this.admins.get(plugin) ?? [];
        if (!user || groups.length === 0) {
          return false;
        }
        const owned = await ownershipEntityRefs();
        return groups.some(group => owned.includes(group.toLowerCase()));
      },
    };
  }
}
