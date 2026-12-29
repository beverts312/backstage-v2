import { connect, Socket } from 'net';
import { KasaAddress } from './address';
import { KasaCommandError } from './errors';
import { encodeMessage, MessageReader } from './protocol';
import { DeviceInfo, readSysinfo } from './sysinfo';

interface Pending {
  resolve(message: string): void;
  reject(error: Error): void;
}

const describe = (error: NodeJS.ErrnoException) => {
  switch (error.code) {
    case 'ECONNREFUSED':
      return new Error(
        'it refused the connection; its firmware may need a TP-Link login, which is not supported',
      );
    case undefined:
      return error;
    default:
      return new Error(error.code);
  }
};

/**
 * A connection to one device, for one request at a time. It has a method for
 * each thing that this library does with a device, and no way to send anything
 * else, as devices can also be renamed, reset or moved to another network.
 */
export class KasaConnection {
  private readonly reader = new MessageReader();
  private pending?: Pending;
  private error?: Error;

  static open(
    address: KasaAddress,
    timeoutMs: number,
  ): Promise<KasaConnection> {
    return new Promise((resolve, reject) => {
      const socket = connect({ ...address, noDelay: true });
      const timer = setTimeout(
        () => socket.destroy(new Error('it does not answer')),
        timeoutMs,
      );
      const onError = (error: Error) => {
        clearTimeout(timer);
        reject(describe(error));
      };
      socket.once('error', onError);
      socket.once('connect', () => {
        clearTimeout(timer);
        socket.off('error', onError);
        resolve(new KasaConnection(address, socket, timeoutMs));
      });
    });
  }

  private constructor(
    readonly address: KasaAddress,
    private readonly socket: Socket,
    private readonly timeoutMs: number,
  ) {
    socket.on('data', (data: Buffer) => {
      try {
        // One that nobody waits for is dropped.
        this.reader.push(data).forEach(message => {
          this.pending?.resolve(message);
          this.pending = undefined;
        });
      } catch (error) {
        this.fail(error as Error);
      }
    });
    socket.on('error', error => this.fail(describe(error)));
    socket.on('close', () => this.fail(new Error('it closed the connection')));
  }

  get isClosed(): boolean {
    return this.error !== undefined;
  }

  close() {
    this.fail(new Error('the connection was closed'));
  }

  async getInfo(): Promise<DeviceInfo> {
    return readSysinfo(await this.ask('system', 'get_sysinfo', {}));
  }

  async setOn(on: boolean, outletId?: string) {
    await this.command(
      'system',
      'set_relay_state',
      { state: on ? 1 : 0 },
      outletId,
    );
  }

  async setBrightness(brightness: number) {
    await this.command('smartlife.iot.dimmer', 'set_brightness', {
      brightness,
    });
  }

  private async command(
    module: string,
    name: string,
    args: object,
    outletId?: string,
  ) {
    const reply = await this.ask(module, name, args, outletId);
    if (reply?.err_code !== 0) {
      throw new KasaCommandError(
        `the device refused it, with error ${Number(reply?.err_code)}`,
      );
    }
  }

  private async ask(
    module: string,
    name: string,
    args: object,
    outletId?: string,
  ): Promise<any> {
    if (this.error) {
      throw this.error;
    }
    const message = await new Promise<string>((resolve, reject) => {
      // Its answer could still come, and would be taken for that to the next
      // request. So the connection can't be used after this.
      const timer = setTimeout(
        () => this.fail(new Error('it does not answer')),
        this.timeoutMs,
      );
      this.pending = {
        resolve(reply) {
          clearTimeout(timer);
          resolve(reply);
        },
        reject(error) {
          clearTimeout(timer);
          reject(error);
        },
      };
      this.socket.write(
        encodeMessage(
          JSON.stringify({
            ...(outletId !== undefined && {
              context: { child_ids: [outletId] },
            }),
            [module]: { [name]: args },
          }),
        ),
      );
    });
    let reply;
    try {
      reply = JSON.parse(message);
    } catch {
      // The original error quotes the message, which can have the location.
      const error = new Error('its answer is not valid');
      this.fail(error);
      throw error;
    }
    // A module that the device doesn't have gives an error in its place.
    return reply?.[module]?.[name] ?? reply?.[module];
  }

  private fail(error: Error) {
    this.error ??= error;
    this.pending?.reject(this.error);
    this.pending = undefined;
    this.socket.destroy();
  }
}
