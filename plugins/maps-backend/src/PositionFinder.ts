import { LoggerService } from '@backstage/backend-plugin-api';
import { Position } from '@beverts312/backstage-plugin-maps-common';
import { Geocoder, GeocodingError } from './Geocoder';
import { PositionStore } from './PositionStore';

/** How many addresses are looked up at the same time. */
const AT_ONCE = 5;

/** Finds addresses in the cache, and the others with Google. */
export class PositionFinder {
  /** So that two people who open the map don't both look up the same. */
  private readonly pending = new Map<string, Promise<Position | undefined>>();

  constructor(
    private readonly options: {
      /** Without it, only the cache is used. */
      geocoder?: Geocoder;
      logger: LoggerService;
      store: PositionStore;
    },
  ) {}

  /** By address. Those that aren't found, or can't be looked up, are left out. */
  async find(addresses: string[]): Promise<Map<string, Position>> {
    const { geocoder, logger, store } = this.options;
    const unique = [...new Set(addresses)];
    const positions = await store.get(unique);
    const missing = geocoder ? unique.filter(a => !positions.has(a)) : [];
    const failures: string[] = [];
    let stopped = false;

    const work = async () => {
      while (missing.length > 0 && !stopped) {
        const address = missing.pop()!;
        try {
          positions.set(address, await this.lookUp(geocoder!, address));
        } catch (error) {
          // Other errors, such as of the database, could have the address in them.
          const known = error instanceof GeocodingError ? error : undefined;
          failures.push(known?.message ?? (error as Error).name);
          stopped = stopped || (known?.affectsAll ?? false);
        }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));

    if (failures.length > 0) {
      logger.warn(
        `Could not look up ${failures.length + missing.length} addresses: ${[
          ...new Set(failures),
        ].join('; ')}`,
      );
    }
    return new Map(
      [...positions].filter((entry): entry is [string, Position] =>
        Boolean(entry[1]),
      ),
    );
  }

  private lookUp(geocoder: Geocoder, address: string) {
    let result = this.pending.get(address);
    if (!result) {
      result = (async () => {
        const position = await geocoder.find(address);
        await this.options.store.set(address, position);
        return position;
      })().finally(() => this.pending.delete(address));
      this.pending.set(address, result);
    }
    return result;
  }
}
