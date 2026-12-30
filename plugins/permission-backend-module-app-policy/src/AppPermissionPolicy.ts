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
import { catalogPolicy, scaffolderPolicy } from './catalogPolicy';
import { contactsPolicy } from './contactsPolicy';
import { devToolsPolicy } from './devToolsPolicy';
import { glossaryPolicy } from './glossaryPolicy';
import { goveePolicy } from './goveePolicy';
import { huePolicy } from './huePolicy';
import { kasaPolicy } from './kasaPolicy';
import { mediaPolicy } from './mediaPolicy';
import { nestPolicy } from './nestPolicy';
import { pagesPolicy } from './pagesPolicy';
import { placesPolicy } from './placesPolicy';
import { ringPolicy } from './ringPolicy';
import { securityPolicy } from './securityPolicy';
import { sensorsPolicy } from './sensorsPolicy';
import { storagePolicy } from './storagePolicy';
import { temporalPolicy } from './temporalPolicy';
import { ubiquitiPolicy } from './ubiquitiPolicy';

/** The settings with admins that aren't `<plugin>.admins`. */
const ADMINS_KEYS: Record<string, string | undefined> = {
  devtools: 'devTools.admins',
  storage: 'global.storage.admin',
};

/** The setting with a plugin's admins. */
const adminsKey = (plugin: string) => ADMINS_KEYS[plugin] ?? `${plugin}.admins`;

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
  /**
   * Whether the user is in one of the groups in `<plugin>.admins`, or for
   * storage, `global.storage.admin`, and for devtools, `devTools.admins`.
   */
  isAdmin(plugin: string): Promise<boolean>;
  /** Whether the user is in one of the groups in `<plugin>.readers`. */
  isReader(plugin: string): Promise<boolean>;
}

/**
 * The app's permission policy. Each plugin with rules has a handler, found
 * by the first part of the permission name; any other permission is allowed.
 *
 * @public
 */
export class AppPermissionPolicy implements PermissionPolicy {
  /** The groups in each setting, such as `pages.admins`. */
  private readonly groups: Map<string, string[]>;
  private readonly plugins: Record<string, PluginPolicy> = {
    pages: pagesPolicy,
    places: placesPolicy,
    glossary: glossaryPolicy,
    calendar: calendarPolicy,
    catalog: catalogPolicy,
    contacts: contactsPolicy,
    devtools: devToolsPolicy,
    scaffolder: scaffolderPolicy,
    hue: huePolicy,
    govee: goveePolicy,
    kasa: kasaPolicy,
    media: mediaPolicy,
    nest: nestPolicy,
    ring: ringPolicy,
    security: securityPolicy,
    sensors: sensorsPolicy,
    storage: storagePolicy,
    temporal: temporalPolicy,
    ubiquiti: ubiquitiPolicy,
  };

  constructor(config: Config, private readonly userInfo: UserInfoService) {
    this.groups = new Map(
      [
        ...Object.keys(this.plugins).map(adminsKey),
        'contacts.readers',
        'ring.readers',
        'security.readers',
        'sensors.readers',
        'temporal.readers',
        'ubiquiti.readers',
      ].map(key => [key, config.getOptionalStringArray(key) ?? []]),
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
    const isIn = async (key: string) => {
      const groups = this.groups.get(key) ?? [];
      if (!user || groups.length === 0) {
        return false;
      }
      const owned = await ownershipEntityRefs();
      return groups.some(group => owned.includes(group.toLowerCase()));
    };
    return {
      user,
      ownershipEntityRefs,
      isAdmin: plugin => isIn(adminsKey(plugin)),
      isReader: plugin => isIn(`${plugin}.readers`),
    };
  }
}
