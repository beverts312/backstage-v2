import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import { Entity } from '@backstage/catalog-model';
import {
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';

/** @public */
export interface DeviceEntityProviderOptions {
  /**
   * The name of the entity provider, such as `ring` or `hue:<bridge>`. The catalog
   * keeps entities by it, so with another name, those from before stay there.
   */
  name: string;
  /**
   * All entities that there should be, such as from `createDeviceEntity`. Throw if the
   * vendor can't be asked, and never leave out some.
   */
  listEntities(): Promise<Entity[]>;
  /**
   * Calls `onChange` when devices are added, removed or renamed. **Not when one is
   * used**, as entities don't say that. Returns a function that stops it.
   */
  subscribe?(onChange: () => void): () => void;
  /**
   * Whether all devices are in the list. If not, the entities stay as they are. By
   * default, only an empty list isn't complete: that is more likely a problem of the
   * vendor than an account without devices.
   */
  isComplete?(entities: Entity[]): boolean;
  /**
   * The names of errors that pass, or that an admin has to do something about. They are
   * a warning in the log, and don't fail the task. `ServiceUnavailableError` always is.
   */
  expectedErrors?: string[];
  /** How long to wait for more changes after one. Not at all by default. */
  settleMs?: number;
  logger: LoggerService;
  /** Looks for changes that `subscribe` didn't tell. */
  taskRunner: SchedulerServiceTaskRunner;
}

/** @public */
export interface DeviceEntityProvider extends EntityProvider {
  /** Makes the catalog match the vendor now. */
  sync(): Promise<void>;
  /** To call when the backend shuts down. */
  stop(): void;
}

class DefaultDeviceEntityProvider implements DeviceEntityProvider {
  private readonly logger: LoggerService;
  private connection?: EntityProviderConnection;
  private unsubscribe?: () => void;
  private timer?: NodeJS.Timeout;
  private last: Promise<void> = Promise.resolve();
  private waiting?: Promise<void>;
  private isStopped = false;

  constructor(private readonly options: DeviceEntityProviderOptions) {
    this.logger = options.logger.child({ target: options.name });
  }

  getProviderName() {
    return this.options.name;
  }

  async connect(connection: EntityProviderConnection) {
    this.connection = connection;
    this.unsubscribe = this.options.subscribe?.(() => this.syncSoon());
    // The schedule may not be due for a while after a restart.
    this.syncSoon();
    await this.options.taskRunner.run({
      id: `${this.options.name}:sync`,
      fn: () => this.sync(),
    });
  }

  stop() {
    this.isStopped = true;
    this.unsubscribe?.();
    clearTimeout(this.timer);
  }

  sync(): Promise<void> {
    // One at a time, so an older list never replaces a newer one. One that hasn't
    // started yet is enough for every change until then.
    this.waiting ??= this.last.then(() => {
      this.waiting = undefined;
      return this.syncNow();
    });
    this.last = this.waiting.catch(() => {});
    return this.waiting;
  }

  private syncSoon() {
    if (this.isStopped) {
      return;
    }
    const run = () => {
      this.sync().catch(error =>
        this.logger.error('Could not update the entities', error),
      );
    };
    const { settleMs } = this.options;
    if (!settleMs) {
      run();
      return;
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(run, settleMs);
    this.timer.unref();
  }

  private async syncNow() {
    const {
      expectedErrors = [],
      isComplete = (all: Entity[]) => all.length > 0,
      name: locationKey,
    } = this.options;
    let entities: Entity[];
    try {
      entities = await this.options.listEntities();
    } catch (error) {
      const { name, message } = error as Error;
      if (!['ServiceUnavailableError', ...expectedErrors].includes(name)) {
        throw error;
      }
      this.logger.warn(`The entities are kept as they are: ${message}`);
      return;
    }
    if (!isComplete(entities)) {
      this.logger.warn(
        'The list is empty or incomplete. The entities are kept',
      );
      return;
    }
    if (this.isStopped) {
      return;
    }
    await this.connection!.applyMutation({
      type: 'full',
      entities: entities.map(entity => ({ entity, locationKey })),
    });
    this.logger.info(`Provided ${entities.length} entities`);
  }
}

/**
 * Keeps the catalog the same as a vendor's list of devices. While the vendor can't be
 * reached, or gives an incomplete list, the entities stay as they are.
 *
 * @public
 */
export function createDeviceEntityProvider(
  options: DeviceEntityProviderOptions,
): DeviceEntityProvider {
  return new DefaultDeviceEntityProvider(options);
}
