/** What an event says about its device. What was detected is not kept. */
const KINDS: Record<string, 'motion' | 'leak'> = {
  motion: 'motion',
  smartDetectZone: 'motion',
  smartDetectLine: 'motion',
  smartDetectLoiterZone: 'motion',
  sensorWaterLeak: 'leak',
};

/** If the end of motion never comes. Each message about it starts this over. */
export const MAX_MOTION_MS = 5 * 60_000;
const MAX_ENDED = 1_000;

export interface Activity {
  active: boolean;
  /** Unix time in milliseconds. */
  lastAt?: number;
  /** When the last one ended. */
  endedAt?: number;
}

const isTime = (value: unknown): value is number =>
  typeof value === 'number' && value > 0 && value < 8.64e15;

/** Remembers which devices have motion or a leak, from the events of a console. */
export class EventLog {
  private readonly active = new Map<
    string,
    { key: string; timer?: NodeJS.Timeout }
  >();
  /** IDs of events that ended, as their start can come later. */
  private readonly ended = new Set<string>();
  private readonly times = new Map<string, Omit<Activity, 'active'>>();

  /** @param onTimeout - Called when motion was ended without an event. */
  constructor(private readonly onTimeout: () => void) {}

  /** Ignores events of other kinds. */
  apply(item: Record<string, unknown>) {
    const { id, type, device, start, end } = item;
    const kind = Object.hasOwn(KINDS, String(type))
      ? KINDS[String(type)]
      : undefined;
    if (!kind || typeof id !== 'string' || typeof device !== 'string') {
      return;
    }
    const key = `${kind}:${device}`;
    const hasEnded = end !== undefined && end !== null;
    const at = [end, start].find(isTime);
    const times = this.times.get(key) ?? {};
    this.times.set(key, {
      ...times,
      ...(at && { lastAt: Math.max(at, times.lastAt ?? 0) }),
      ...(hasEnded && {
        endedAt: Math.max(at ?? Date.now(), times.endedAt ?? 0),
      }),
    });

    clearTimeout(this.active.get(id)?.timer);
    this.active.delete(id);
    if (hasEnded) {
      this.ended.add(id);
      if (this.ended.size > MAX_ENDED) {
        this.ended.delete(this.ended.values().next().value!);
      }
      return;
    }
    if (this.ended.has(id)) {
      return;
    }
    this.active.set(id, {
      key,
      // A leak goes on until the console says otherwise.
      ...(kind === 'motion' && { timer: this.endLater(id) }),
    });
  }

  get(kind: 'motion' | 'leak', device: string): Activity {
    const key = `${kind}:${device}`;
    return {
      ...this.times.get(key),
      active: [...this.active.values()].some(event => event.key === key),
    };
  }

  /** Forgets what is going on, as its end may be missed. Not when it last was. */
  disconnect() {
    this.active.forEach(({ timer }) => clearTimeout(timer));
    this.active.clear();
  }

  private endLater(id: string) {
    const timer = setTimeout(() => {
      this.active.delete(id);
      this.onTimeout();
    }, MAX_MOTION_MS);
    timer.unref();
    return timer;
  }
}
