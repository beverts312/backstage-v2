import { AddressInfo, createServer, Server, Socket } from 'net';
import { encodeMessage, MessageReader } from '../protocol';

export const LATITUDE = 123456;

/** The sysinfo of a device, with the fields that real ones have. */
export function sysinfo(id: string, more: Record<string, unknown> = {}) {
  return {
    err_code: 0,
    mic_type: 'IOT.SMARTPLUGSWITCH',
    model: 'HS103(US)',
    alias: `Device ${id}`,
    deviceId: id.padEnd(40, '0'),
    mac: `00:00:5E:00:53:${id}`,
    sw_ver: '1.0.3 Build 1',
    hw_ver: '5.0',
    rssi: -50,
    latitude_i: LATITUDE,
    longitude_i: LATITUDE,
    feature: 'TIM',
    relay_state: 0,
    ...more,
  } as Record<string, any>;
}

export function stripSysinfo(id: string, outlets = 3) {
  const { relay_state: _, ...info } = sysinfo(id, { model: 'HS300(US)' });
  return {
    ...info,
    children: Array.from({ length: outlets }, (_child, i) => ({
      id: `${info.deviceId}0${i}`,
      alias: `Outlet ${id}-${i + 1}`,
      state: 0,
    })),
  } as Record<string, any>;
}

/** Speaks the protocol of a Kasa device, at an address of its own. */
export class StubKasa {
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
  private port = 0;

  private constructor(private server: Server, public info: any) {}

  static async start(info: Record<string, any>): Promise<StubKasa> {
    const stub: StubKasa = new StubKasa(
      createServer(socket => stub.onConnection(socket)),
      info,
    );
    await stub.listen();
    return stub;
  }

  get address() {
    return { host: '127.0.0.1', port: this.port };
  }

  /** Comes back at the same address, if it was there before. */
  async listen() {
    await new Promise<void>(resolve => {
      this.server.listen(this.port, '127.0.0.1', resolve);
    });
    this.port = (this.server.address() as AddressInfo).port;
  }

  dropConnections() {
    this.sockets.forEach(socket => socket.destroy());
  }

  async close() {
    if (!this.server.listening) return;
    const closed = new Promise(resolve => {
      this.server.close(resolve);
    });
    this.dropConnections();
    await closed;
  }

  private onConnection(socket: Socket) {
    this.connections++;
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

  answer({ context, ...request }: any) {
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
