import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import {
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import { GoveeLight } from '@beverts312/backstage-plugin-govee-common';
import { GoveeService } from '@beverts312/backstage-plugin-govee-node';
import { toEntity } from './toEntity';

/** These pass, so are no reason for an error. */
const PASSING_ERRORS = ['ServiceUnavailableError', 'GoveeRateLimitError'];

/**
 * Provides an entity for every light of the Govee account.
 *
 * @public
 */
export class GoveeEntityProvider implements EntityProvider {
  private readonly govee: GoveeService;
  private readonly logger: LoggerService;
  private readonly owner: string;
  private readonly taskRunner: SchedulerServiceTaskRunner;
  private connection?: EntityProviderConnection;
  private unsubscribe?: () => void;
  private last: Promise<void> = Promise.resolve();

  constructor(options: {
    govee: GoveeService;
    logger: LoggerService;
    owner: string;
    taskRunner: SchedulerServiceTaskRunner;
  }) {
    this.govee = options.govee;
    this.logger = options.logger.child({ target: this.getProviderName() });
    this.owner = options.owner;
    this.taskRunner = options.taskRunner;
  }

  getProviderName() {
    return 'govee';
  }

  async connect(connection: EntityProviderConnection) {
    this.connection = connection;
    this.unsubscribe = this.govee.subscribe(event => {
      // Not `state`: the entities don't say whether a light is on.
      if (event.type === 'lights') {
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
   * Makes the catalog match the account. If Govee can't be asked, the entities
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
      this.logger.error('Could not update the Govee entities', error),
    );
  }

  private async syncNow() {
    let lights: GoveeLight[];
    try {
      lights = await this.govee.listLights();
    } catch (error) {
      const { name, message } = error as Error;
      if (!PASSING_ERRORS.includes(name)) {
        throw error;
      }
      this.logger.warn(`The Govee entities are kept as they are: ${message}`);
      return;
    }
    // More likely a problem at Govee than an account that has a key and no
    // lights, and using it would remove every entity.
    if (!lights.length) {
      this.logger.warn('Govee listed no lights, so the entities are kept');
      return;
    }
    const locationKey = this.getProviderName();
    await this.connection!.applyMutation({
      type: 'full',
      entities: lights.map(light => ({
        entity: toEntity(light, this.owner),
        locationKey,
      })),
    });
    this.logger.info(`Provided ${lights.length} Govee entities`);
  }
}
