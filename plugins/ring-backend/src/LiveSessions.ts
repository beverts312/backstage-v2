import { LoggerService } from '@backstage/backend-plugin-api';
import { RingDevice } from '@beverts312/backstage-plugin-ring-common';
import { RingService } from '@beverts312/backstage-plugin-ring-node';
import { randomUUID } from 'node:crypto';

/** What most devices allow. Ring doesn't say how long it is for one. */
const BATTERY_MS = 30_000;
const MAINS_MS = 60_000;
/** Ring ends a session itself, so this is only for one that it did not. */
const END_AFTER_MS = 5_000;
/** How long after its end a session can still be followed by another. */
const RENEW_MS = 30_000;

interface LiveSession {
  user: string;
  deviceId: string;
  durationMs: number;
  /** At Ring. Undefined once it was ended. It never leaves the backend. */
  url?: string;
  timers: NodeJS.Timeout[];
}

/**
 * The live video that users of this backend watch. In memory, as it is over in a minute.
 * With several backends, another one may get the next request: then a renewal counts as a
 * new start, and a session that the browser ends goes on until its limit.
 */
export class LiveSessions {
  private readonly sessions = new Map<string, LiveSession>();
  private isStopped = false;

  constructor(
    private readonly options: { logger: LoggerService; ring: RingService },
  ) {}

  /** The one with this ID, if the user watches or just watched this device with it. */
  find(id: string | undefined, user: string, deviceId: string) {
    const session = id ? this.sessions.get(id) : undefined;
    return session?.user === user && session.deviceId === deviceId
      ? session
      : undefined;
  }

  async start(request: {
    user: string;
    deviceId: string;
    offer: string;
    /** From the one before, or by the device. */
    durationMs: number;
  }) {
    const { offer, ...rest } = request;
    const { deviceId, durationMs } = rest;
    const { answer, sessionUrl: url } = await this.options.ring.startLive(
      deviceId,
      offer,
    );
    const id = randomUUID();
    const session: LiveSession = { ...rest, url, timers: [] };
    this.sessions.set(id, session);
    session.timers.push(
      setTimeout(() => this.close(session), durationMs + END_AFTER_MS).unref(),
      setTimeout(() => this.sessions.delete(id), durationMs + RENEW_MS).unref(),
    );
    if (this.isStopped) {
      await this.close(session);
    }
    return { id, answer, durationMs };
  }

  /** Does nothing for one that is over, or of someone else. */
  async end(id: string, user: string): Promise<void> {
    const session = this.sessions.get(id);
    if (session?.user === user) {
      await this.close(session);
    }
  }

  async stop(): Promise<void> {
    this.isStopped = true;
    const all = [...this.sessions.values()];
    this.sessions.clear();
    await Promise.all(
      all.map(session => {
        session.timers.forEach(timer => clearTimeout(timer));
        return this.close(session);
      }),
    );
  }

  private async close(session: LiveSession): Promise<void> {
    const { url } = session;
    if (!url) {
      return;
    }
    session.url = undefined;
    try {
      await this.options.ring.endLive(url);
    } catch (error) {
      // It ends by itself.
      this.options.logger.debug('Could not end live video', error as Error);
    }
  }
}

export const durationOf = ({ hasBattery }: RingDevice) =>
  hasBattery ? BATTERY_MS : MAINS_MS;
