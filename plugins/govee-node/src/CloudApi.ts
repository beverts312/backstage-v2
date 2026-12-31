import { randomUUID } from 'crypto';
import { setTimeout as sleep } from 'timers/promises';
import { ServiceUnavailableError } from '@backstage/errors';
import { GoveeConfig } from './config';
import { GoveeCommandError, GoveeRateLimitError, stopped } from './errors';
import { GoveeLimits } from './limits';

/** What Govee's cloud API answers, as far as it is used here. */
export interface ApiCapability {
  type: string;
  instance: string;
  parameters?: {
    dataType?: string;
    range?: { min: number; max: number; precision?: number };
    options?: Array<{ name: string; value: number }>;
  };
}
export interface ApiDevice {
  /** The model. */
  sku: string;
  /** The device ID. */
  device: string;
  deviceName?: string;
  type?: string;
  capabilities?: ApiCapability[];
}
export interface ApiCapabilityState {
  type: string;
  instance: string;
  state?: { value?: unknown };
}
export interface ApiCommand {
  type: string;
  instance: string;
  value: number;
}
type DeviceRef = Pick<ApiDevice, 'sku' | 'device'>;

const BASE_PATH = '/router/api/v1';
const MAX_ATTEMPTS = 4;
const NOT_GOVEE = 'the answer was not what Govee sends';

const isSuccess = (code: unknown) => code === undefined || code === 200;

function messageOf(answer: any): string | undefined {
  const message = answer.msg || answer.message;
  return typeof message === 'string' ? message.slice(0, 200) : undefined;
}

const unavailable = (reason: string) =>
  new ServiceUnavailableError(`Could not use Govee's cloud: ${reason}`);

const tooMany = (waitMs: number) =>
  new GoveeRateLimitError(
    `Govee had too many requests. Try again in ${Math.ceil(
      waitMs / 1000,
    )} seconds.`,
  );

/**
 * Speaks HTTP with Govee's cloud. A command that Govee refuses is a
 * `GoveeCommandError`, too many requests a `GoveeRateLimitError`, and any
 * other failure a `ServiceUnavailableError`. None includes the API key.
 */
export class CloudApi {
  private pausedUntil = -Infinity;

  constructor(
    private readonly config: GoveeConfig,
    private readonly limits: GoveeLimits,
    private readonly signal: AbortSignal,
  ) {}

  async listDevices(): Promise<ApiDevice[]> {
    const { data, ...answer } = await this.request('GET', '/user/devices');
    this.checkRead(answer);
    if (!Array.isArray(data)) {
      throw unavailable(NOT_GOVEE);
    }
    return data;
  }

  async getState({ sku, device }: DeviceRef): Promise<ApiCapabilityState[]> {
    const answer = await this.request('POST', '/device/state', { sku, device });
    this.checkRead(answer);
    if (!Array.isArray(answer.payload?.capabilities)) {
      throw unavailable(NOT_GOVEE);
    }
    return answer.payload.capabilities;
  }

  async control({ sku, device }: DeviceRef, command: ApiCommand) {
    const answer = await this.request('POST', '/device/control', {
      sku,
      device,
      capability: command,
    });
    // Some failures are only in the state of the capability.
    const state = answer.capability?.state;
    if (
      !isSuccess(answer.code) ||
      state?.status === 'failure' ||
      state?.errorCode
    ) {
      throw new GoveeCommandError(
        `Govee refused the change: ${
          messageOf(answer) ?? state?.errorMsg ?? 'it did not say why'
        }`,
      );
    }
  }

  private checkRead(answer: any) {
    if (!isSuccess(answer.code)) {
      throw unavailable(messageOf(answer) ?? `it gave code ${answer.code}`);
    }
  }

  private async request(
    method: string,
    path: string,
    payload?: object,
  ): Promise<any> {
    let waited = 0;
    for (let attempt = 1; ; attempt++) {
      const pause = this.pausedUntil - performance.now();
      if (pause > 0) {
        throw tooMany(pause);
      }
      const { status, body, retryAfterMs } = await this.send(
        method,
        path,
        payload,
      );
      let answer: any;
      try {
        answer = JSON.parse(body);
      } catch {
        // reported below
      }
      // Govee also puts errors in the body of an answer with status 200.
      const code = status === 200 ? answer?.code : status;
      if (code === 429) {
        const wait = retryAfterMs ?? this.limits.retryMs * 2 ** (attempt - 1);
        waited += wait;
        if (attempt < MAX_ATTEMPTS && waited <= this.limits.maxRetryMs) {
          await sleep(wait, undefined, { signal: this.signal }).catch(() => {
            throw stopped();
          });
          continue;
        }
        // Asking again would only make it last longer.
        const pauseMs = retryAfterMs ?? this.limits.pauseMs;
        this.pausedUntil = performance.now() + pauseMs;
        throw tooMany(pauseMs);
      }
      if (code === 401 || code === 403) {
        throw unavailable('it refused the API key');
      }
      if (status !== 200) {
        throw unavailable(`it answered with status ${status}`);
      }
      if (!answer || typeof answer !== 'object') {
        throw unavailable(NOT_GOVEE);
      }
      return answer;
    }
  }

  private async send(method: string, path: string, payload?: object) {
    try {
      const response = await fetch(`${this.config.apiUrl}${BASE_PATH}${path}`, {
        method,
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'govee-api-key': this.config.apiKey,
        },
        ...(payload && {
          body: JSON.stringify({ requestId: randomUUID(), payload }),
        }),
        // A redirect would send the key somewhere else.
        redirect: 'error',
        signal: AbortSignal.any([
          this.signal,
          AbortSignal.timeout(this.limits.requestTimeoutMs),
        ]),
      });
      const seconds = Number(response.headers.get('retry-after') || NaN);
      return {
        status: response.status,
        body: await response.text(),
        ...(seconds >= 0 && { retryAfterMs: seconds * 1000 }),
      };
    } catch (error) {
      if (this.signal.aborted) {
        throw stopped();
      }
      const { name, message, cause } = error as Error;
      throw unavailable(
        name === 'TimeoutError'
          ? 'it did not answer in time'
          : (cause as Error | undefined)?.message || message,
      );
    }
  }
}
