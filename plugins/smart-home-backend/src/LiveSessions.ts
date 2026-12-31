import { randomUUID } from 'node:crypto';
import { LiveVideo } from '@beverts312/backstage-plugin-smart-home-common';
import { ProviderConnection } from './ProviderConnection';

/** The vendor ends a session itself, so this is only for one that it did not. */
const END_AFTER_MS = 5_000;
/** How long after its end a session can still be followed by another. */
const RENEW_MS = 30_000;

interface LiveSession {
  user: string;
  entityRef: string;
  provider: ProviderConnection;
  /** At the vendor. Undefined once it was ended. It never leaves the backend. */
  session?: string;
  timers: NodeJS.Timeout[];
}

/**
 * The live video that users of this backend watch. In memory, as it is over soon. With
 * several backends, another one may get the next request: then a renewal counts as a new
 * start, and a session that the browser ends goes on until its limit.
 */
export class LiveSessions {
  private readonly sessions = new Map<string, LiveSession>();
  private isStopped = false;

  /** Whether the user watches, or just watched, this device with that session. */
  has(id: string | undefined, user: string, entityRef: string): boolean {
    const found = id === undefined ? undefined : this.sessions.get(id);
    return found?.user === user && found.entityRef === entityRef;
  }

  async start(request: {
    user: string;
    entityRef: string;
    provider: ProviderConnection;
    deviceId: string;
    offer: string;
  }): Promise<LiveVideo> {
    const { deviceId, entityRef, offer, provider, user } = request;
    const { answer, durationMs, session } = await provider.startLive(
      deviceId,
      offer,
    );
    const id = randomUUID();
    const live: LiveSession = {
      user,
      entityRef,
      provider,
      session,
      timers: [],
    };
    this.sessions.set(id, live);
    live.timers.push(
      setTimeout(() => void this.close(live), durationMs + END_AFTER_MS),
      setTimeout(() => this.sessions.delete(id), durationMs + RENEW_MS),
    );
    live.timers.forEach(timer => timer.unref());
    if (this.isStopped) {
      await this.remove(id, live);
    }
    return { id, answer, durationMs };
  }

  /** Does nothing for one that is over, or of someone else. */
  async end(id: string, user: string): Promise<void> {
    const live = this.sessions.get(id);
    if (live?.user === user) {
      await this.close(live);
    }
  }

  async stop(): Promise<void> {
    this.isStopped = true;
    await Promise.all(
      [...this.sessions].map(([id, live]) => this.remove(id, live)),
    );
  }

  private async remove(id: string, live: LiveSession) {
    live.timers.forEach(timer => clearTimeout(timer));
    this.sessions.delete(id);
    await this.close(live);
  }

  private async close(live: LiveSession): Promise<void> {
    const { session } = live;
    if (session !== undefined) {
      live.session = undefined;
      await live.provider.endLive(session);
    }
  }
}
