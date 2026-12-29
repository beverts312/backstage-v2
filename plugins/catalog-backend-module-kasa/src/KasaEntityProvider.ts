import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import {
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import { KasaDevice } from '@beverts312/backstage-plugin-kasa-common';
import { KasaService } from '@beverts312/backstage-plugin-kasa-node';
import { toEntity } from './toEntity';

/**
 * Provides an entity for every Kasa device in config, and every outlet.
 *
 * @public
 */
export class KasaEntityProvider implements EntityProvider {
  private readonly kasa: KasaService;
  private readonly logger: LoggerService;
  private readonly owner: string;
  private readonly taskRunner: SchedulerServiceTaskRunner;
  private connection?: EntityProviderConnection;
  private unsubscribe?: () => void;
  private last: Promise<void> = Promise.resolve();
  /** The next sync, if it has yet to start. */
  private waiting?: Promise<void>;
  /** The addresses that were last logged as reasons to remove nothing. */
  private loggedUnknown = '';

  constructor(options: {
    kasa: KasaService;
    logger: LoggerService;
    owner: string;
    taskRunner: SchedulerServiceTaskRunner;
  }) {
    this.kasa = options.kasa;
    this.logger = options.logger.child({ target: this.getProviderName() });
    this.owner = options.owner;
    this.taskRunner = options.taskRunner;
  }

  getProviderName() {
    return 'kasa';
  }

  async connect(connection: EntityProviderConnection) {
    this.connection = connection;
    this.unsubscribe = this.kasa.subscribe(event => {
      // Not `state`: the entities don't say whether a device is on.
      if (event.type === 'devices') {
        this.syncInBackground();
      }
    });
    // The schedule may not be due for a while after a restart.
    this.syncInBackground();
    await this.taskRunner.run({
      id: `${this.getProviderName()}:sync`,
      fn: () => this.sync(),
    });
  }

  stop() {
    this.unsubscribe?.();
  }

  /** Makes the catalog match the devices, as far as they are known. */
  sync(): Promise<void> {
    // One that has yet to start will do, as devices often come several at once.
    if (!this.waiting) {
      // One at a time, so an older list never replaces a newer one.
      this.waiting = this.last.then(() => {
        this.waiting = undefined;
        return this.syncNow();
      });
      this.last = this.waiting.catch(() => {});
    }
    return this.waiting;
  }

  private syncInBackground() {
    this.sync().catch(error =>
      this.logger.error('Could not update the Kasa entities', error),
    );
  }

  private async syncNow() {
    const devices = await this.kasa.listDevices();
    const unknown = this.findUnknown(devices);
    const locationKey = this.getProviderName();
    const entities = devices.map(device => ({
      entity: toEntity(device, this.owner),
      locationKey,
    }));
    // A device that hasn't answered since the start may have an entity from
    // before. Which one isn't known, so then none is removed.
    await this.connection!.applyMutation(
      unknown.length
        ? { type: 'delta', added: entities, removed: [] }
        : { type: 'full', entities },
    );
    this.logger.debug(`Provided ${entities.length} Kasa entities`);
    if (this.loggedUnknown !== unknown.join()) {
      this.loggedUnknown = unknown.join();
      this.logger.info(
        unknown.length
          ? `No Kasa entity is removed for now, as it isn't known which device is at ${unknown.join(
              ', ',
            )}`
          : 'Every Kasa device is known, so entities of others are removed',
      );
    }
  }

  /**
   * The addresses in config whose device is not in the list. Also those with a
   * device that is at another address too: it has moved, and the one that was
   * there has yet to be found.
   */
  private findUnknown(devices: KasaDevice[]): string[] {
    const missing = new Set(devices.map(({ deviceId }) => deviceId));
    return this.kasa
      .listHosts()
      .filter(({ deviceId }) => !deviceId || !missing.delete(deviceId))
      .map(({ host }) => host);
  }
}
