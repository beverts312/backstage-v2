import dgram, { Socket } from 'dgram';
import type { FakeLocalLightOptions, RunningFakeLocalLight } from './FakeGovee';
import { FakeDevice } from './fixtures';

const HOST = '127.0.0.1';

/**
 * Local control of a light over UDP: Govee calls it "LAN Control". Commands
 * get no answer; only `scan` and `devStatus` do, at a fixed port.
 */
export async function listenLocal(
  options: FakeLocalLightOptions,
  target: {
    light: FakeDevice;
    change(values: Record<string, number>): void;
  },
): Promise<RunningFakeLocalLight> {
  const { light, change } = target;

  const statusOf = ({ values }: FakeDevice) => ({
    onOff: values.powerSwitch,
    brightness: values.brightness,
    color: {
      r: Math.floor(values.colorRgb / 0x10000),
      g: Math.floor(values.colorRgb / 0x100) % 0x100,
      b: values.colorRgb % 0x100,
    },
    colorTemInKelvin: values.colorTemperatureK,
  });

  const scan = (cmd: string) =>
    cmd === 'scan'
      ? {
          ip: HOST,
          device: light.device.device,
          sku: light.device.sku,
          bleVersionHard: '3.01.01',
          bleVersionSoft: '1.03.01',
          wifiVersionHard: '1.00.10',
          wifiVersionSoft: '1.02.03',
        }
      : undefined;

  const command = (cmd: string, data: any) => {
    if (cmd === 'devStatus') {
      return statusOf(light);
    }
    if (cmd === 'turn' && [0, 1].includes(data.value)) {
      change({ powerSwitch: data.value });
    } else if (cmd === 'brightness' && data.value >= 1 && data.value <= 100) {
      change({ brightness: data.value });
    } else if (cmd === 'colorwc') {
      // The color only counts without a temperature.
      const { color, colorTemInKelvin } = data;
      if (colorTemInKelvin) {
        change({ colorTemperatureK: colorTemInKelvin });
      } else if (color) {
        change({ colorRgb: color.r * 0x10000 + color.g * 0x100 + color.b });
      }
    }
    return undefined;
  };

  const listen = async (
    port: number,
    answer: (cmd: string, data: any) => object | undefined,
  ): Promise<Socket> => {
    const socket = dgram.createSocket('udp4');
    socket.on('message', (message, { address }) => {
      let reply: object | undefined;
      let cmd: string;
      try {
        const { msg } = JSON.parse(message.toString('utf8'));
        cmd = msg.cmd;
        // Without power, or what it doesn't understand: no answer.
        reply = light.online ? answer(cmd, msg.data ?? {}) : undefined;
      } catch {
        return;
      }
      if (reply) {
        socket.send(
          JSON.stringify({ msg: { cmd, data: reply } }),
          options.replyPort,
          address,
        );
      }
    });
    await new Promise<void>((resolve, reject) => {
      socket.once('error', reject);
      socket.bind(port, HOST, () => {
        socket.off('error', reject);
        resolve();
      });
    });
    return socket;
  };
  const close = (socket: Socket) =>
    new Promise<void>(resolve => {
      socket.close(resolve);
    });

  const scanSocket = await listen(options.scanPort ?? 0, scan);
  let commandSocket: Socket;
  try {
    commandSocket = await listen(options.commandPort ?? 0, command);
  } catch (error) {
    await close(scanSocket);
    throw error;
  }
  return {
    host: HOST,
    scanPort: scanSocket.address().port,
    commandPort: commandSocket.address().port,
    close: async () => {
      await Promise.all([close(scanSocket), close(commandSocket)]);
    },
  };
}
