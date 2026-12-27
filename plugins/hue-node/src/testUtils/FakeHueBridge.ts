import http, { IncomingMessage, ServerResponse } from 'http';
import https from 'https';
import { AddressInfo } from 'net';
import {
  ClipConnectivity,
  ClipDevice,
  ClipEvent,
  ClipGroup,
  ClipLight,
  ClipLightUpdate,
  ClipRef,
  ClipResource,
  mergeClip,
} from '../clip';
import { FAKE_HUE, fakePlug, fakeResources } from './fixtures';

/** Options for a {@link FakeHueBridge}. @public */
export interface FakeHueBridgeOptions {
  /** How often events are sent. A real bridge does so every second. */
  eventIntervalMs?: number;
  /** Refuse commands that come much faster than a bridge allows. */
  rateLimit?: boolean;
}

/** A fake bridge that is listening. @public */
export interface RunningFakeHueBridge {
  url: string;
  close(): Promise<void>;
}

const json = (response: ServerResponse, status: number, body: unknown) => {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
};
const failure = (response: ServerResponse, status: number, message: string) =>
  json(response, status, { errors: [{ description: message }], data: [] });

/**
 * Behaves like a Hue bridge for the part of its API the Hue plugins use:
 * pairing, reading everything, controlling lights and groups, and events. Its
 * lights are in {@link FAKE_HUE}.
 *
 * Use `listen` for a server of its own, or mount `handler` in another one.
 *
 * @public
 */
export class FakeHueBridge {
  /** The commands received, oldest first. */
  readonly commands: Array<{ type: string; id: string; body: object }> = [];

  private readonly resources = new Map<string, ClipResource>(
    fakeResources().map(r => [r.id, r]),
  );
  private readonly eventIntervalMs: number;
  private readonly rateLimit: boolean;
  private readonly keys = new Set<string>([FAKE_HUE.applicationKey]);
  private readonly streams = new Set<ServerResponse>();
  private readonly pending: Record<
    'update' | 'add' | 'delete',
    Map<string, object>
  > = { update: new Map(), add: new Map(), delete: new Map() };
  private flushTimer?: NodeJS.Timeout;
  private eventCount = 0;
  private nextDevice = 100;
  private linkButtonUntil = 0;
  private refusals = 0;
  private commandTimes: number[] = [];
  private lastGroupAt = -Infinity;

  constructor(options: FakeHueBridgeOptions = {}) {
    this.eventIntervalMs = options.eventIntervalMs ?? 1000;
    this.rateLimit = options.rateLimit ?? true;
    this.updateGroups();
    this.clearEvents();
  }

  /** Handles a request; paths are relative to where it is mounted. */
  readonly handler = (request: IncomingMessage, response: ServerResponse) => {
    this.handle(request, response).catch(error =>
      failure(response, 400, String(error)),
    );
  };

  /** Listens on a free port of this machine, with TLS if given a key. */
  async listen(tls?: {
    key: string;
    cert: string;
  }): Promise<RunningFakeHueBridge> {
    const server = tls
      ? https.createServer(tls, this.handler)
      : http.createServer(this.handler);
    await new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address() as AddressInfo;
    return {
      url: `${tls ? 'https' : 'http'}://127.0.0.1:${port}`,
      close: () =>
        new Promise(resolve => {
          this.clearEvents();
          server.close(() => resolve());
          server.closeAllConnections();
        }),
    };
  }

  /** Allows pairing for 30 seconds, like the button on a bridge. */
  pressLinkButton() {
    this.linkButtonUntil = Date.now() + 30_000;
  }

  /** Answers the next commands with status 429. */
  refuseCommands(count: number) {
    this.refusals = count;
  }

  /** Breaks every open event stream. */
  dropEventStreams() {
    this.streams.forEach(stream => stream.destroy());
  }

  /** Changes a light as a wall switch would, given its device ID. */
  changeLight(deviceId: string, update: ClipLightUpdate) {
    this.servicesOf(deviceId, 'light').forEach(light =>
      this.updateLight(light as ClipLight, update),
    );
    this.updateGroups();
  }

  /** Renames a device, room or zone, as the Hue app would. */
  rename(id: string, name: string) {
    this.patch(id, { metadata: { name } });
  }

  /** Gives a device power, or takes it away. */
  setReachable(deviceId: string, reachable: boolean) {
    const status = reachable ? 'connected' : 'connectivity_issue';
    this.servicesOf(deviceId, 'zigbee_connectivity').forEach(({ id }) =>
      this.patch(id, { status }),
    );
  }

  /** Adds a smart plug, and gives its device ID. */
  addPlug(name: string): string {
    const plug = fakePlug(this.nextDevice++, name);
    for (const resource of plug) {
      this.resources.set(resource.id, resource);
      this.queueEvent('add', resource);
    }
    return plug[0].id;
  }

  /** Removes a device, with its services and its place in rooms and zones. */
  removeDevice(deviceId: string) {
    const device = this.resources.get(deviceId) as ClipDevice;
    const gone = [deviceId, ...device.services.map(({ rid }) => rid)];
    for (const id of gone) {
      const { type } = this.resources.get(id)!;
      this.resources.delete(id);
      this.pending.update.delete(id);
      this.queueEvent('delete', { id, type });
    }
    for (const resource of [...this.resources.values()]) {
      const { children } = resource as ClipGroup;
      if (children?.some(({ rid }) => gone.includes(rid))) {
        this.patch(resource.id, {
          children: children.filter(({ rid }) => !gone.includes(rid)),
        });
      }
    }
    this.updateGroups();
  }

  private async handle(request: IncomingMessage, response: ServerResponse) {
    const path = (request.url ?? '/').split('?')[0];
    if (request.method === 'POST' && path === '/api') {
      this.pair(await readBody(request), response);
      return;
    }
    const key = request.headers['hue-application-key'];
    if (typeof key !== 'string' || !this.keys.has(key)) {
      failure(response, 403, 'unauthorized application key');
      return;
    }
    if (request.method === 'GET' && path === '/eventstream/clip/v2') {
      this.openStream(response);
      return;
    }
    const [, type, id] =
      path.match(/^\/clip\/v2\/resource(?:\/([a-z_]+)(?:\/([^/]+))?)?$/) ?? [];
    if (!path.startsWith('/clip/v2/resource')) {
      failure(response, 404, 'Not Found');
    } else if (request.method === 'GET') {
      const data = [...this.resources.values()].filter(
        r => (!type || r.type === type) && (!id || r.id === id),
      );
      if (id && !data.length) {
        failure(response, 404, 'Not Found');
      } else {
        json(response, 200, { errors: [], data });
      }
    } else if (
      request.method === 'PUT' &&
      (type === 'light' || type === 'grouped_light') &&
      this.resources.get(id)?.type === type
    ) {
      this.command(type, id, await readBody(request), response);
    } else {
      failure(response, 404, 'Not Found');
    }
  }

  private pair(body: any, response: ServerResponse) {
    if (typeof body?.devicetype !== 'string') {
      json(response, 200, [
        {
          error: {
            type: 5,
            address: '',
            description: 'invalid/missing parameters in body',
          },
        },
      ]);
    } else if (Date.now() > this.linkButtonUntil) {
      json(response, 200, [
        {
          error: {
            type: 101,
            address: '',
            description: 'link button not pressed',
          },
        },
      ]);
    } else {
      const username = `fake-key-${this.keys.size}`;
      this.keys.add(username);
      json(response, 200, [{ success: { username } }]);
    }
  }

  private command(
    type: 'light' | 'grouped_light',
    id: string,
    body: ClipLightUpdate,
    response: ServerResponse,
  ) {
    if (this.isTooFast(type)) {
      failure(response, 429, 'Too many requests');
      return;
    }
    this.commands.push({ type, id, body });
    const target = this.resources.get(id) as ClipLight;
    const lights =
      type === 'light' ? [target] : this.lightsOf(target.owner.rid);
    const problems = lights
      .filter(light => !this.isReachable(light))
      .map(light => ({
        description: `device (light) ${light.id} has communication issues, command (.on) may not have effect`,
      }));
    lights
      .filter(light => this.isReachable(light))
      .forEach(light => this.updateLight(light, body));
    this.updateGroups();
    // For a group, a bridge doesn't say which lights it could not reach.
    const errors = type === 'light' ? problems : [];
    json(response, errors.length ? 207 : 200, {
      errors,
      data: [{ rid: id, rtype: type }],
    });
  }

  private isTooFast(type: string): boolean {
    if (this.refusals > 0) {
      this.refusals--;
      return true;
    }
    if (!this.rateLimit) {
      return false;
    }
    // Some slack, as the network can bring requests closer together.
    const now = performance.now();
    this.commandTimes = this.commandTimes.filter(time => time > now - 1000);
    if (
      this.commandTimes.length >= 12 ||
      (type === 'grouped_light' && now - this.lastGroupAt < 800)
    ) {
      return true;
    }
    this.commandTimes.push(now);
    if (type === 'grouped_light') {
      this.lastGroupAt = now;
    }
    return false;
  }

  private updateLight(light: ClipLight, update: ClipLightUpdate) {
    this.patch(light.id, {
      ...(update.on ? { on: update.on } : {}),
      ...(update.dimming && light.dimming ? { dimming: update.dimming } : {}),
      ...(update.color_temperature && light.color_temperature
        ? {
            color_temperature: {
              ...update.color_temperature,
              mirek_valid: true,
            },
          }
        : {}),
      // If both are sent, color wins.
      ...(update.color && light.color
        ? {
            color: update.color,
            ...(light.color_temperature
              ? { color_temperature: { mirek: null, mirek_valid: false } }
              : {}),
          }
        : {}),
    });
  }

  private updateGroups() {
    for (const resource of [...this.resources.values()]) {
      if (resource.type === 'grouped_light') {
        const lit = this.lightsOf(resource.owner!.rid).filter(l => l.on?.on);
        const levels = lit.flatMap(l => (l.dimming ? [l.dimming] : []));
        const total = levels.reduce((sum, l) => sum + l.brightness, 0);
        this.patch(resource.id, {
          on: { on: lit.length > 0 },
          dimming: { brightness: levels.length ? total / levels.length : 0 },
        });
      }
    }
  }

  private isReachable(light: ClipLight): boolean {
    return this.servicesOf(light.owner.rid, 'zigbee_connectivity').every(
      service => (service as ClipConnectivity).status === 'connected',
    );
  }

  private lightsOf(groupId: string): ClipLight[] {
    const { children } = this.resources.get(groupId) as ClipGroup;
    return children.flatMap(({ rid, rtype }) =>
      rtype === 'device'
        ? (this.servicesOf(rid, 'light') as ClipLight[])
        : [this.resources.get(rid) as ClipLight],
    );
  }

  private servicesOf(id: string, type: string): ClipResource[] {
    const { services } = this.resources.get(id) as unknown as {
      services: ClipRef[];
    };
    return services
      .filter(({ rtype }) => rtype === type)
      .map(({ rid }) => this.resources.get(rid)!);
  }

  /** Changes a resource, and sends an event with what is different. */
  private patch(id: string, patch: Record<string, unknown>) {
    const current = this.resources.get(id)!;
    const next = mergeClip(current, patch);
    const changed = Object.fromEntries(
      Object.entries(patch).filter(
        ([key]) => JSON.stringify(current[key]) !== JSON.stringify(next[key]),
      ),
    );
    if (Object.keys(changed).length) {
      this.resources.set(id, next);
      this.queueEvent('update', { id, type: current.type, ...changed });
    }
  }

  private queueEvent(
    type: 'update' | 'add' | 'delete',
    item: ClipEvent['data'][number],
  ) {
    const items = this.pending[type];
    items.set(item.id, mergeClip(items.get(item.id) ?? {}, item));
    this.flushTimer ??= setTimeout(() => this.flush(), this.eventIntervalMs);
    this.flushTimer.unref();
  }

  private flush() {
    this.flushTimer = undefined;
    const creationtime = new Date().toISOString();
    const events: Array<ClipEvent & { id: string; creationtime: string }> = [];
    for (const type of ['add', 'update', 'delete'] as const) {
      const data = [...this.pending[type].values()] as ClipEvent['data'];
      if (data.length) {
        const id = `event-${++this.eventCount}`;
        events.push({ creationtime, id, type, data });
      }
      this.pending[type].clear();
    }
    const message = `id: ${this.eventCount}:0\ndata: ${JSON.stringify(
      events,
    )}\n\n`;
    this.streams.forEach(stream => stream.write(message));
  }

  private clearEvents() {
    clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    Object.values(this.pending).forEach(items => items.clear());
  }

  private openStream(response: ServerResponse) {
    response.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
    });
    response.write(': hi\n\n');
    this.streams.add(response);
    response.on('close', () => this.streams.delete(response));
  }
}

async function readBody(request: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
