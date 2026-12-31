import {
  AuditorService,
  AuthService,
  BackstageCredentials,
  BackstageUserPrincipal,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import {
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  InputError,
  NotAllowedError,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import { JsonObject } from '@backstage/types';
import {
  cameraViewPermission,
  ControllableCapability,
  DEVICE_CAPABILITIES,
  DEVICE_CONTROL_PERMISSIONS,
  DEVICE_READ_PERMISSIONS,
  DeviceCapabilities,
  DeviceCapability,
  DeviceChange,
  DeviceDescription,
  DeviceItem,
  DeviceProblem,
  DevicesByRefsResponse,
  DeviceSpec,
  DeviceState,
  getDeviceSpec,
  LiveRequest,
  LiveVideo,
  MEASURES,
  normalizeDeviceChange,
  ProviderList,
  SensorReadings,
  SnapshotResult,
} from '@beverts312/backstage-plugin-smart-home-common';
import { LiveSessions } from './LiveSessions';
import { isProtectedFrom, withProtection } from './protection';
import { ProviderConnection } from './ProviderConnection';
import {
  checkRequest,
  DeviceChangeRequest,
  hasTemperature,
  toDeviceChange,
} from './temperature';

type AuditorRequest = Parameters<AuditorService['createEvent']>[0]['request'];
type User = BackstageCredentials<BackstageUserPrincipal>;

/** An entity whose provider has the device. */
interface FoundDevice {
  entityRef: string;
  spec: DeviceSpec;
  provider: ProviderConnection;
  /** What it can do is only taken from here, and never from the entity. */
  device: DeviceDescription;
  /** Whether it can do more, which the caller didn't ask for. */
  isPart?: boolean;
  /** Whether the caller asked for some capabilities, and so for no more than these. */
  isNarrowed?: boolean;
}
type Lookup =
  | FoundDevice
  | {
      problem: DeviceProblem;
      /** What the entity says, if there is one that is valid. */
      spec?: DeviceSpec;
    };

const problem = (reason: DeviceProblem['reason'], message: string) => ({
  problem: { reason, message },
});

function toError({ message, reason }: DeviceProblem): Error {
  switch (reason) {
    case 'invalid':
    case 'not-a-device':
      return new InputError(message);
    case 'not-allowed':
      return new NotAllowedError(message);
    case 'unavailable':
      return new ServiceUnavailableError(message);
    default:
      return new NotFoundError(message);
  }
}

const capabilitiesOf = ({ device }: FoundDevice) =>
  DEVICE_CAPABILITIES.filter(each => device.capabilities[each]);

/**
 * Whether the caller may see none of it. A device without capabilities is for everyone who
 * may see devices, except a recorder: that it is offline says that no camera records.
 */
function isHidden(
  found: FoundDevice,
  readable: Set<DeviceCapability>,
): boolean {
  const all = capabilitiesOf(found);
  return all.length
    ? !all.some(each => readable.has(each))
    : found.device.type === 'recorder' && !readable.has('camera');
}

/** Whether the provider has to be asked, for what the caller may see. */
function needsState(
  found: FoundDevice,
  readable: Set<DeviceCapability>,
): boolean {
  if (isHidden(found, readable)) {
    return false;
  }
  const all = capabilitiesOf(found);
  // One without any, such as a bridge, only has whether it can be reached.
  return (
    !all.length ||
    all.some(
      each =>
        readable.has(each) &&
        !(each === 'sensor' && found.provider.hasReadings),
    )
  );
}

/**
 * Whether the provider is asked for no more than the diagnostics, such as the battery of
 * something that is only a sensor. Not if only its readings were asked for, as floor plans do.
 */
function needsDiagnostics(
  found: FoundDevice,
  readable: Set<DeviceCapability>,
): boolean {
  const { sensor, ...others } = found.device.capabilities;
  return (
    !found.isNarrowed &&
    found.provider.hasReadings &&
    readable.has('sensor') &&
    sensor !== undefined &&
    !Object.values(others).some(Boolean)
  );
}

/** Only the entries of an object with these keys. */
const pick = <T extends object>(object: T, keys: readonly string[]) =>
  Object.fromEntries(
    Object.entries(object).filter(
      ([key, value]) => keys.includes(key) && value !== undefined,
    ),
  ) as Partial<T>;

/** Leaves out what wasn't asked for. `undefined` if the device has none of it. */
function narrow(found: Lookup, wanted: DeviceCapability[]): Lookup | undefined {
  if ('problem' in found) {
    // Not the problem of a lamp to someone who asked for sensors.
    return found.spec &&
      !found.spec.capabilities.some(each => wanted.includes(each))
      ? undefined
      : found;
  }
  const { device } = found;
  const capabilities = pick(device.capabilities, wanted);
  const count = Object.keys(capabilities).length;
  return count
    ? {
        ...found,
        device: { ...device, capabilities },
        isPart: count < capabilitiesOf(found).length,
        isNarrowed: true,
      }
    : undefined;
}

/**
 * What callers may do with devices: the providers, with permission checks and an audit
 * trail. Everything that acts for someone goes through this.
 */
export class DeviceController {
  constructor(
    private readonly options: {
      auditor: AuditorService;
      auth: AuthService;
      catalog: CatalogService;
      live: LiveSessions;
      permissions: PermissionsService;
      providers: ReadonlyMap<string, ProviderConnection>;
      staleAfterMs: number;
    },
  ) {}

  async listProviders(
    credentials: BackstageCredentials,
  ): Promise<ProviderList> {
    await this.getReadable(credentials);
    const items = await Promise.all(
      [...this.options.providers.values()].map(each => each.getInfo()),
    );
    return { items: items.sort((a, b) => a.title.localeCompare(b.title)) };
  }

  /**
   * The devices in the same order. One that can't be had doesn't fail the rest.
   *
   * @param wanted - Only gives these, and asks vendors for nothing else. All by default.
   */
  async getAll(
    credentials: BackstageCredentials,
    entityRefs: string[],
    wanted?: DeviceCapability[],
  ): Promise<DevicesByRefsResponse> {
    const readable = await this.getReadable(credentials);
    const found = new Map(
      [...(await this.lookUp(credentials, entityRefs))].flatMap(
        ([entityRef, each]) => {
          const narrowed = wanted ? narrow(each, wanted) : each;
          return narrowed ? [[entityRef, narrowed] as const] : [];
        },
      ),
    );
    const states = await this.getStates(
      [...found.values()].flatMap(each => ('problem' in each ? [] : each)),
      readable,
    );
    return {
      items: entityRefs.map(entityRef => {
        const each = found.get(entityRef);
        if (!each) {
          return { entityRef };
        }
        return {
          entityRef,
          ...('problem' in each
            ? { problem: each.problem }
            : this.toItem(each, readable, states.get(each.provider))),
        };
      }),
    };
  }

  /** Fails if there is no state. */
  async get(
    credentials: BackstageCredentials,
    entityRef: string,
  ): Promise<DeviceItem> {
    const { items } = await this.getAll(credentials, [entityRef]);
    if (!items[0].state) {
      throw toError(items[0].problem!);
    }
    return items[0];
  }

  async change(
    credentials: BackstageCredentials,
    entityRef: string,
    change: DeviceChangeRequest,
    request?: AuditorRequest,
  ): Promise<DeviceItem> {
    return this.audited(
      credentials,
      { eventId: 'state-change', entityRef, request, meta: { change } },
      async user => {
        checkRequest(change);
        const capability = Object.keys(change)[0] as ControllableCapability;
        await this.authorize(
          user,
          DEVICE_CONTROL_PERMISSIONS[capability],
          `You are not allowed to control the ${capability} of devices`,
        );
        const found = await this.find(user, entityRef);
        const { device, provider, spec } = found;
        if (!device.capabilities[capability] || !provider.canChange) {
          throw new InputError(
            `'${entityRef}' has no ${capability} to control`,
          );
        }
        const normalized = normalizeDeviceChange(
          await this.resolve(found, change),
        );
        if (isProtectedFrom(spec.protected, normalized)) {
          throw new NotAllowedError(
            `'${entityRef}' is protected, so it can't be switched`,
          );
        }
        // First, as failing after the change would say that it did not work.
        const readable = await this.getReadable(user);
        const state = await provider.setState(device.deviceId, normalized);
        return {
          entityRef,
          ...this.toItem(found, readable, new Map([[device.deviceId, state]])),
        };
      },
    );
  }

  /** One temperature depends on the mode that the thermostat has now. */
  private async resolve(
    { device, provider }: FoundDevice,
    change: DeviceChangeRequest,
  ): Promise<DeviceChange> {
    if (!hasTemperature(change)) {
      return change;
    }
    const { deviceId, name } = device;
    if (change.thermostat.mode !== undefined) {
      return toDeviceChange(change, { name });
    }
    const state = (await provider.getStates([deviceId])).get(deviceId);
    if (state instanceof Error) {
      throw state;
    }
    return toDeviceChange(change, { name, mode: state?.thermostat?.mode });
  }

  /** Has no image if the camera has none. */
  async getSnapshot(
    credentials: BackstageCredentials,
    entityRef: string,
    request?: AuditorRequest,
  ): Promise<SnapshotResult> {
    return this.audited(
      credentials,
      { eventId: 'snapshot', entityRef, request },
      async user => {
        const { device, provider } = await this.findCamera(user, entityRef);
        if (!provider.hasSnapshots) {
          throw new InputError(`'${entityRef}' has no snapshots`);
        }
        const snapshot = await provider.getSnapshot(device.deviceId);
        if (!snapshot) {
          return {};
        }
        const { contentType, data, takenAt } = snapshot;
        return {
          image: {
            contentType,
            data: data.toString('base64'),
            ...(takenAt && { takenAt: takenAt.toISOString() }),
          },
        };
      },
    );
  }

  /**
   * Starts live video. Only the first session of someone who watches on is audited, and
   * not those that follow it.
   */
  async startLive(
    credentials: BackstageCredentials,
    entityRef: string,
    { follows, offer }: LiveRequest,
    request?: AuditorRequest,
  ): Promise<LiveVideo> {
    const { auth, live } = this.options;
    const start = async (user: User) => {
      const { device, provider } = await this.findCamera(user, entityRef);
      if (!device.capabilities.camera?.live || !provider.hasLive) {
        throw new InputError(`'${entityRef}' has no live video`);
      }
      return live.start({
        user: user.principal.userEntityRef,
        entityRef,
        provider,
        deviceId: device.deviceId,
        offer,
      });
    };
    if (
      auth.isPrincipal(credentials, 'user') &&
      live.has(follows, credentials.principal.userEntityRef, entityRef)
    ) {
      return start(credentials);
    }
    return this.audited(
      credentials,
      { eventId: 'live', entityRef, request },
      start,
    );
  }

  /** Ends live video that the user started. It is fine if it is over. */
  async endLive(credentials: BackstageCredentials, id: string): Promise<void> {
    const { principal } = this.checkUser(credentials);
    await this.options.live.end(id, principal.userEntityRef);
  }

  /** The capabilities that the caller may see the state of. */
  private async getReadable(
    credentials: BackstageCredentials,
  ): Promise<Set<DeviceCapability>> {
    const decisions = await this.options.permissions.authorize(
      DEVICE_CAPABILITIES.map(capability => ({
        permission: DEVICE_READ_PERMISSIONS[capability],
      })),
      { credentials },
    );
    const readable = DEVICE_CAPABILITIES.filter(
      (_, i) => decisions[i].result === AuthorizeResult.ALLOW,
    );
    if (!readable.length) {
      throw new NotAllowedError('You are not allowed to see devices');
    }
    return new Set(readable);
  }

  /** Finds devices by the refs as they were given. */
  private async lookUp(
    credentials: BackstageCredentials,
    entityRefs: string[],
  ): Promise<Map<string, Lookup>> {
    const parsed = new Map(
      entityRefs.map(entityRef => {
        try {
          return [entityRef, stringifyEntityRef(parseEntityRef(entityRef))];
        } catch {
          return [entityRef, undefined];
        }
      }),
    );
    const refs = [...new Set([...parsed.values()].flatMap(ref => ref ?? []))];
    // As the caller, so that nobody learns of entities they may not see.
    const { items } = refs.length
      ? await this.options.catalog.getEntitiesByRefs(
          {
            entityRefs: refs,
            fields: ['apiVersion', 'kind', 'metadata', 'spec'],
          },
          { credentials },
        )
      : { items: [] };
    const read = new Map(
      refs.map((ref, i) => [ref, this.readEntity(ref, items[i])]),
    );

    const providers = new Set(
      [...read.values()].flatMap(each =>
        'provider' in each ? each.provider : [],
      ),
    );
    const lists = new Map(
      await Promise.all(
        [...providers].map(
          async provider =>
            [
              provider,
              await provider.listDevices().catch((error: Error) => error),
            ] as const,
        ),
      ),
    );

    const partial = await this.findPartial([...read.values()], lists);

    return new Map(
      [...parsed].map(([given, ref]): [string, Lookup] => {
        if (ref === undefined) {
          return [
            given,
            problem('invalid', `'${given}' is not a full entity ref`),
          ];
        }
        const each = read.get(ref)!;
        if ('problem' in each) {
          return [given, each];
        }
        const { spec } = each;
        const devices = lists.get(each.provider)!;
        if (devices instanceof Error) {
          return [given, { spec, ...problem('unavailable', devices.message) }];
        }
        const device = devices.get(each.spec.deviceId);
        if (device) {
          return [given, { entityRef: ref, ...each, device }];
        }
        const { title } = each.provider;
        return [
          given,
          {
            spec,
            ...(partial.has(each.provider)
              ? problem(
                  'unavailable',
                  `Some devices of ${title} can't be reached, and '${ref}' isn't among the others`,
                )
              : problem(
                  'unknown-device',
                  `${title} has no device for '${ref}'`,
                )),
          },
        ];
      }),
    );
  }

  /**
   * The providers that don't have all of these devices, and can't reach some now. One that
   * is missing may still be there.
   */
  private async findPartial(
    wanted: (Pick<FoundDevice, 'provider' | 'spec'> | object)[],
    lists: Map<ProviderConnection, Map<string, DeviceDescription> | Error>,
  ): Promise<Set<ProviderConnection>> {
    const incomplete = new Set<ProviderConnection>();
    for (const each of wanted) {
      if ('provider' in each) {
        const devices = lists.get(each.provider);
        if (devices instanceof Map && !devices.has(each.spec.deviceId)) {
          incomplete.add(each.provider);
        }
      }
    }
    const infos = await Promise.all(
      [...incomplete].map(
        async provider => [provider, await provider.getInfo()] as const,
      ),
    );
    return new Set(
      infos.flatMap(([provider, { status }]) =>
        status === 'partial' ? provider : [],
      ),
    );
  }

  private readEntity(
    ref: string,
    entity: Entity | undefined,
  ):
    | Pick<FoundDevice, 'provider' | 'spec'>
    | { problem: DeviceProblem; spec?: DeviceSpec } {
    if (!entity) {
      return problem('not-found', `There is no entity '${ref}'`);
    }
    const parsed = getDeviceSpec(entity);
    if (!parsed) {
      return problem('not-a-device', `'${ref}' is not a smart home device`);
    }
    if (!parsed.success) {
      return problem('invalid', `'${ref}': ${parsed.errors.join('; ')}`);
    }
    const provider = this.options.providers.get(parsed.data.provider);
    return provider
      ? { provider, spec: parsed.data }
      : {
          spec: parsed.data,
          ...problem(
            'no-provider',
            `The provider '${parsed.data.provider}' of '${ref}' is not installed`,
          ),
        };
  }

  private async find(
    credentials: BackstageCredentials,
    entityRef: string,
  ): Promise<FoundDevice> {
    const found = (await this.lookUp(credentials, [entityRef])).get(entityRef)!;
    if ('problem' in found) {
      throw toError(found.problem);
    }
    return found;
  }

  private async findCamera(user: User, entityRef: string) {
    await this.authorize(
      user,
      cameraViewPermission,
      'You are not allowed to see snapshots and live video',
    );
    const found = await this.find(user, entityRef);
    if (!found.device.capabilities.camera) {
      throw new InputError(`'${entityRef}' has no camera`);
    }
    return found;
  }

  /** Only asks for what the caller may see, and what isn't known already. */
  private async getStates(
    found: FoundDevice[],
    readable: Set<DeviceCapability>,
  ): Promise<
    Map<ProviderConnection, ReadonlyMap<string, DeviceState | Error> | Error>
  > {
    const wanted = new Map<ProviderConnection, Set<string>>();
    for (const each of found) {
      if (needsState(each, readable) || needsDiagnostics(each, readable)) {
        const ids = wanted.get(each.provider) ?? new Set();
        wanted.set(each.provider, ids.add(each.device.deviceId));
      }
    }
    return new Map(
      await Promise.all(
        [...wanted].map(
          async ([provider, ids]) =>
            [
              provider,
              await provider.getStates([...ids]).catch((error: Error) => error),
            ] as const,
        ),
      ),
    );
  }

  /** What the caller may see of a device. */
  private toItem(
    found: FoundDevice,
    readable: Set<DeviceCapability>,
    states?: ReadonlyMap<string, DeviceState | Error> | Error,
  ): Omit<DeviceItem, 'entityRef'> {
    const { device, entityRef, isPart, provider, spec } = found;
    const all = capabilitiesOf(found);
    const visible = all.filter(each => readable.has(each));
    if (isHidden(found, readable)) {
      return problem(
        'not-allowed',
        `You are not allowed to see the state of '${entityRef}'`,
      );
    }
    const capabilities: DeviceCapabilities = pick(device.capabilities, visible);
    const { roomHint } = device;
    const about = { capabilities, ...(roomHint && { roomHint }) };
    const answer =
      states instanceof Error ? states : states?.get(device.deviceId);
    const given = answer instanceof Error ? undefined : answer;
    const known =
      capabilities.sensor && provider.hasReadings
        ? provider.getReadings(device.deviceId)
        : undefined;

    const isAsked = needsState(found, readable);
    let failed: { problem?: DeviceProblem } = {};
    if (isAsked && answer instanceof Error) {
      failed = problem('unavailable', answer.message);
    } else if (isAsked ? !given : !known) {
      failed = problem(
        'unavailable',
        `${provider.title} gave no state of '${entityRef}'`,
      );
    }
    // Diagnostics alone don't say how it is.
    if (!known && !(isAsked && given)) {
      return { ...about, ...failed };
    }

    const parts = given ? pick(given, visible) : {};
    if (provider.hasReadings) {
      delete parts.sensor;
    }
    const readings = known?.readings ?? parts.sensor;
    return {
      ...about,
      state: {
        // By its readings, if it is only a sensor to the caller.
        reachable: isAsked ? given?.reachable ?? false : known!.reachable,
        ...parts,
        ...(parts.switch && {
          switch: withProtection(parts.switch, spec.protected),
        }),
        ...(readings && {
          sensor: pick(
            readings,
            MEASURES.filter(each =>
              capabilities.sensor?.measures.includes(each),
            ),
          ) as SensorReadings,
        }),
        // It is about all of the device, such as when a camera was last online.
        ...(given?.diagnostics &&
          !isPart &&
          visible.length === all.length && { diagnostics: given.diagnostics }),
      },
      ...(readings && { staleAfterMs: this.options.staleAfterMs }),
      ...failed,
    };
  }

  /**
   * Records an audit event, also if the user may not do this. Only for users: permission
   * checks always allow other services, such as static tokens.
   */
  private async audited<T>(
    credentials: BackstageCredentials,
    what: {
      eventId: string;
      entityRef: string;
      request?: AuditorRequest;
      meta?: object;
    },
    action: (user: User) => Promise<T>,
  ): Promise<T> {
    const { auditor, auth } = this.options;
    const { entityRef, eventId, meta, request } = what;
    const event = await auditor.createEvent({
      eventId,
      severityLevel: 'medium',
      request,
      meta: {
        entityRef,
        ...(meta as JsonObject),
        // Without a request, the event does not say who it was.
        ...(auth.isPrincipal(credentials, 'user') && {
          user: credentials.principal.userEntityRef,
        }),
      },
    });
    let result: T;
    try {
      result = await action(this.checkUser(credentials));
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
    await event.success();
    return result;
  }

  private checkUser(credentials: BackstageCredentials): User {
    if (!this.options.auth.isPrincipal(credentials, 'user')) {
      throw new NotAllowedError('Only users can do this');
    }
    return credentials;
  }

  private async authorize(
    credentials: BackstageCredentials,
    permission: BasicPermission,
    refusal: string,
  ) {
    const [decision] = await this.options.permissions.authorize(
      [{ permission }],
      { credentials },
    );
    if (decision.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(refusal);
    }
  }
}
