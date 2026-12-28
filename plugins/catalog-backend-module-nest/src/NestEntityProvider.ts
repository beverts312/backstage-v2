import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import {
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import { NestThermostat } from '@beverts312/backstage-plugin-nest-common';
import { NestService } from '@beverts312/backstage-plugin-nest-node';
import { toEntity } from './toEntity';

/** These pass, so are no reason for an error. */
const PASSING_ERRORS = ['ServiceUnavailableError', 'NestRateLimitError'];

/**
 * Provides an entity for every thermostat of the Nest account.
 *
 * @public
 */
export class NestEntityProvider implements EntityProvider {
  private readonly nest: NestService;
  private readonly logger: LoggerService;
  private readonly owner: string;
  private readonly taskRunner: SchedulerServiceTaskRunner;
  private connection?: EntityProviderConnection;
  private unsubscribe?: () => void;
  private last: Promise<void> = Promise.resolve();

  constructor(options: {
    nest: NestService;
    logger: LoggerService;
    owner: string;
    taskRunner: SchedulerServiceTaskRunner;
  }) {
    this.nest = options.nest;
    this.logger = options.logger.child({ target: this.getProviderName() });
    this.owner = options.owner;
    this.taskRunner = options.taskRunner;
  }

  getProviderName() {
    return 'nest';
  }

  async connect(connection: EntityProviderConnection) {
    this.connection = connection;
    this.unsubscribe = this.nest.subscribe(event => {
      // Not `state`: the entities don't say what a thermostat reports.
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

  /**
   * Makes the catalog match the account. If Nest can't be asked, the entities
   * stay as they are.
   */
  sync(): Promise<void> {
    // One at a time, so an older list never replaces a newer one.
    const next = this.last.then(() => this.syncNow());
    this.last = next.catch(() => {});
    return next;
  }

  private syncInBackground() {
    this.sync().catch(error =>
      this.logger.error('Could not update the Nest entities', error),
    );
  }

  private async syncNow() {
    let thermostats: NestThermostat[];
    try {
      thermostats = await this.nest.listDevices();
    } catch (error) {
      const { name, message } = error as Error;
      if (!PASSING_ERRORS.includes(name)) {
        throw error;
      }
      this.logger.warn(`The Nest entities are kept as they are: ${message}`);
      return;
    }
    // More likely a problem at Google than an account that is linked and has no
    // thermostats, and using it would remove every entity.
    if (!thermostats.length) {
      this.logger.warn('Nest listed no thermostats, so the entities are kept');
      return;
    }
    const locationKey = this.getProviderName();
    await this.connection!.applyMutation({
      type: 'full',
      entities: thermostats.map(thermostat => ({
        entity: toEntity(thermostat, this.owner),
        locationKey,
      })),
    });
    this.logger.info(`Provided ${thermostats.length} Nest entities`);
  }
}
