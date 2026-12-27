import dgram, { Socket } from 'dgram';
import { FAKE_GOVEE, FakeGovee, RunningFakeGovee } from '../testUtils';

const { colorLight, offlineLight, whiteLight } = FAKE_GOVEE;

describe('FakeGovee', () => {
  let close: Array<() => Promise<unknown>>;
  beforeEach(() => {
    close = [];
  });
  afterEach(async () => {
    await Promise.all(close.map(stop => stop()));
  });

  describe('cloud', () => {
    let cloud: RunningFakeGovee;
    const start = async (fake: FakeGovee) => {
      cloud = await fake.listen();
      close.push(cloud.close);
      return fake;
    };
    const post = async (path: string, payload: object) => {
      const response = await fetch(`${cloud.url}/router/api/v1${path}`, {
        method: 'POST',
        headers: { 'Govee-API-Key': FAKE_GOVEE.apiKey },
        body: JSON.stringify({ requestId: 'test', payload }),
      });
      return { status: response.status, body: await response.json() };
    };
    const white = { sku: 'H6000', device: whiteLight };
    const control = (instance: string, value: unknown, device = white) =>
      post('/device/control', {
        ...device,
        capability: {
          type: `devices.capabilities.${
            instance === 'brightness' ? 'range' : 'on_off'
          }`,
          instance,
          value,
        },
      });
    const power = async () =>
      (await post('/device/state', white)).body.payload.capabilities.find(
        (c: any) => c.instance === 'powerSwitch',
      ).state.value;

    it('needs the API key', async () => {
      await start(new FakeGovee());
      const response = await fetch(`${cloud.url}/router/api/v1/user/devices`);
      expect(response.status).toBe(401);
      expect(await response.text()).toBe('');
    });

    it('takes a while to know a state', async () => {
      await start(new FakeGovee({ stateDelayMs: 100 }));
      expect((await control('powerSwitch', 1)).body.code).toBe(200);
      expect(await power()).toBe(0);
      await new Promise(resolve => setTimeout(resolve, 110));
      expect(await power()).toBe(1);
    });

    it.each([
      ['devices not support this instance', 'nope', 1, white],
      ['Invalid parameter type', 'brightness', '5', white],
      ['Parameter value out of range', 'brightness', 101, white],
      ['devices not exist', 'brightness', 5, { ...white, device: 'nope' }],
      [
        'Device is offline',
        'powerSwitch',
        1,
        { sku: 'H7021', device: offlineLight },
      ],
    ])('says "%s"', async (msg, instance, value, device) => {
      const fake = await start(new FakeGovee());
      expect(await control(instance, value, device as typeof white)).toEqual({
        status: 200,
        body: expect.objectContaining({ code: 400, msg }),
      });
      expect(fake.commands).toEqual([]);
    });

    it('refuses commands that come too fast', async () => {
      await start(new FakeGovee());
      const statuses = await Promise.all(
        Array.from({ length: 10 }, () => control('brightness', 5)),
      );
      const refused = statuses.filter(({ status }) => status === 429);
      expect(refused.length).toBeGreaterThanOrEqual(2);
      expect(refused.length).toBeLessThan(5);
    });
  });

  describe('local control', () => {
    let client: Socket;
    let received: any[];
    let light: Awaited<ReturnType<FakeGovee['listenLocal']>>;
    let fake: FakeGovee;

    beforeEach(async () => {
      fake = new FakeGovee();
      received = [];
      client = dgram.createSocket('udp4');
      client.on('message', message =>
        received.push(JSON.parse(message.toString())),
      );
      await new Promise<void>(resolve => {
        client.bind(0, '127.0.0.1', resolve);
      });
      close.push(
        () =>
          new Promise<void>(resolve => {
            client.close(resolve);
          }),
      );
      light = await fake.listenLocal({ replyPort: client.address().port });
      close.push(light.close);
    });
    const send = (cmd: string, data: object, port = light.commandPort) =>
      client.send(JSON.stringify({ msg: { cmd, data } }), port, light.host);
    const reply = async () => {
      while (!received.length) {
        await new Promise(resolve => setTimeout(resolve, 2));
      }
      return received.shift().msg;
    };

    it('can be found', async () => {
      send('scan', { account_topic: 'reserve' }, light.scanPort);
      expect(await reply()).toEqual({
        cmd: 'scan',
        data: expect.objectContaining({
          ip: light.host,
          device: colorLight,
          sku: 'H6199',
        }),
      });
    });

    it('can be changed, which only shows when asked', async () => {
      send('turn', { value: 0 });
      send('brightness', { value: 20 });
      send('colorwc', { color: { r: 1, g: 2, b: 3 }, colorTemInKelvin: 0 });
      send('devStatus', {});
      expect(await reply()).toEqual({
        cmd: 'devStatus',
        data: {
          onOff: 0,
          brightness: 20,
          color: { r: 1, g: 2, b: 3 },
          colorTemInKelvin: 0,
        },
      });
      send('colorwc', {
        color: { r: 0, g: 0, b: 0 },
        colorTemInKelvin: 4000,
      });
      send('devStatus', {});
      expect((await reply()).data.colorTemInKelvin).toBe(4000);
      expect(received).toEqual([]);
    });

    it('says nothing without power, or to nonsense', async () => {
      fake.setOnline(colorLight, false);
      send('devStatus', {});
      await new Promise(resolve => setTimeout(resolve, 30));
      fake.setOnline(colorLight, true);
      client.send('nonsense', light.commandPort, light.host);
      send('devStatus', {});
      await reply();
      await new Promise(resolve => setTimeout(resolve, 30));
      expect(received).toEqual([]);
    });
  });
});
