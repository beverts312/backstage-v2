import {
  FakeAnswer,
  FakeGovee,
  FakeRequest,
  RunningFakeGovee,
} from '../testUtils/FakeGovee';

/**
 * A fake Govee that can also give answers it normally wouldn't, and that
 * remembers every request.
 */
export class StubGovee extends FakeGovee {
  readonly requests: FakeRequest[] = [];
  /** Answers to give instead, for the next requests. */
  answers: FakeAnswer[] = [];
  /** Answers wait for this. */
  gate: Promise<unknown> = Promise.resolve();
  private server?: RunningFakeGovee;

  constructor() {
    super({ rateLimit: false, stateDelayMs: 0 });
    this.devices.set('bluetooth', {
      device: {
        sku: 'H6001',
        device: 'bluetooth',
        deviceName: 'Bluetooth only',
        type: 'devices.types.light',
        capabilities: [],
      },
      online: true,
      values: {},
    });
  }

  async start() {
    this.server = await this.listen();
    return this.server.url;
  }

  async stop() {
    await this.server?.close();
  }

  count(path: string) {
    return this.requests.filter(request => request.path === path).length;
  }

  /** The commands, such as `['powerSwitch', 1]`. */
  sent() {
    return this.commands.map(({ instance, value }) => [instance, value]);
  }

  /** Makes the cloud not know something of a light. */
  forget(deviceId: string) {
    this.devices.get(deviceId)!.values = {};
  }

  protected async answer(request: FakeRequest) {
    this.requests.push(request);
    // As it was when asked, however long the answer takes.
    const answer = this.answers.shift() ?? (await super.answer(request));
    await this.gate;
    return answer;
  }
}
