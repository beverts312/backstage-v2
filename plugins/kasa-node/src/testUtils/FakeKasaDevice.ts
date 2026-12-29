import { AddressInfo, createServer, Server, Socket } from 'net';
import { encodeMessage, MessageReader } from '../protocol';

/** A change made at the device itself. @public */
export interface FakeKasaChange {
  on?: boolean;
  /** Only for dimmers. Unlike in Backstage, this doesn't turn it on. */
  brightness?: number;
  /** Which outlet of a strip to switch, from 1. All of them if left out. */
  outlet?: number;
  /** Whether it answers, as if unplugged when false. */
  online?: boolean;
}

/**
 * One fake device, at a port of its own on this machine. It speaks the real
 * protocol.
 *
 * @public
 */
export class FakeKasaDevice {
  /** Everything it was asked to change. */
  readonly commands: any[] = [];
  /** How many connections were made. */
  connections = 0;
  /** What to do with a request, if not answer it. */
  onRequest?: (
    request: any,
    socket: Socket,
  ) => 'ignore' | { raw: string } | undefined;
  private readonly sockets = new Set<Socket>();
  private online = true;

  private constructor(
    private readonly server: Server,
    /** What it says of itself: its `sysinfo`. */
    public info: Record<string, any>,
    private port: number,
  ) {}

  /** Uses any free port if none is given. */
  static async start(
    info: Record<string, any>,
    port = 0,
  ): Promise<FakeKasaDevice> {
    const device: FakeKasaDevice = new FakeKasaDevice(
      createServer(socket => device.onConnection(socket)),
      info,
      port,
    );
    await device.listen();
    return device;
  }

  /** As in `kasa.hosts`. */
  get host(): string {
    return `127.0.0.1:${this.port}`;
  }

  get address(): { host: string; port: number } {
    return { host: '127.0.0.1', port: this.port };
  }

  /** Changes it as if at the wall, or with the Kasa app. */
  set({ on, brightness, outlet, online }: FakeKasaChange): void {
    const { children } = this.info;
    if (brightness !== undefined) {
      this.info.brightness = brightness;
    }
    if (on !== undefined && children) {
      children.forEach((child: { state: number }, i: number) => {
        if (outlet === undefined || outlet === i + 1) {
          child.state = Number(on);
        }
      });
    } else if (on !== undefined) {
      this.info.relay_state = Number(on);
    }
    if (online !== undefined) {
      this.online = online;
      if (!online) {
        this.dropConnections();
      }
    }
  }

  /** Comes back at the same address, if it was there before. */
  async listen(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(this.port, '127.0.0.1', () => {
        this.server.off('error', reject);
        resolve();
      });
    });
    this.port = (this.server.address() as AddressInfo).port;
  }

  dropConnections(): void {
    this.sockets.forEach(socket => socket.destroy());
  }

  async close(): Promise<void> {
    if (!this.server.listening) return;
    const closed = new Promise(resolve => {
      this.server.close(resolve);
    });
    this.dropConnections();
    await closed;
  }

  private onConnection(socket: Socket) {
    this.connections++;
    if (!this.online) {
      socket.destroy();
      return;
    }
    this.sockets.add(socket);
    socket.on('close', () => this.sockets.delete(socket));
    socket.on('error', () => {});
    const reader = new MessageReader();
    socket.on('data', (data: Buffer) => {
      for (const message of reader.push(data)) {
        const request = JSON.parse(message);
        const special = this.onRequest?.(request, socket);
        if (special !== 'ignore') {
          socket.write(
            encodeMessage(special?.raw ?? JSON.stringify(this.answer(request))),
          );
        }
      }
    });
  }

  /** Does what is asked, and gives the answer to send. */
  answer({ context, ...request }: any): unknown {
    if (request.system?.get_sysinfo) {
      return { system: { get_sysinfo: this.info } };
    }
    this.commands.push(context ? { context, ...request } : request);
    const ok = { err_code: 0 };
    if (request.system?.set_relay_state) {
      const { state } = request.system.set_relay_state;
      for (const child of this.info.children ?? []) {
        if (context.child_ids.includes(child.id)) child.state = state;
      }
      if (!this.info.children) this.info.relay_state = state;
      return { system: { set_relay_state: ok } };
    }
    const dimmer = request['smartlife.iot.dimmer'];
    if (dimmer && this.info.brightness !== undefined) {
      this.info.brightness = dimmer.set_brightness.brightness;
      return { 'smartlife.iot.dimmer': { set_brightness: ok } };
    }
    return { [Object.keys(request)[0]]: { err_code: -1 } };
  }
}
