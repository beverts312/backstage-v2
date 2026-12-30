import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import {
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import { RingDevice } from '@beverts312/backstage-plugin-ring-common';
import { RingService } from '@beverts312/backstage-plugin-ring-node';
import { toEntity } from './toEntity';

/** These pass, or an admin has to do something, so are no reason for an error. */
const EXPECTED_ERRORS = [
  'RingLinkError',
  'RingRateLimitError',
  'ServiceUnavailableError',
];

/**
 * Provides an entity for every doorbell and camera of the linked Ring account.
 *
 * @public
 */
export class RingEntityProvider implements EntityProvider {
  private readonly ring: RingService;
  private readonly logger: LoggerService;
  private readonly owner: string;
  private readonly taskRunner: SchedulerServiceTaskRunner;
  private connection?: EntityProviderConnection;
  private unsubscribe?: () => void;
  private last: Promise<void> = Promise.resolve();
  private waiting?: Promise<void>;

  constructor(options: {
    ring: RingService;
    logger: LoggerService;
    owner: string;
    taskRunner: SchedulerServiceTaskRunner;
  }) {
    this.ring = options.ring;
    this.logger = options.logger.child({ target: this.getProviderName() });
    this.owner = options.owner;
    this.taskRunner = options.taskRunner;
  }

  getProviderName() {
    return 'ring';
  }

  async connect(connection: EntityProviderConnection) {
    this.connection = connection;
    this.unsubscribe = this.ring.subscribe(({ type }) => {
      // Not the others: the entities don't say what happens.
      if (type === 'devices' || type === 'link') {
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
   * Makes the catalog match the account. If Ring can't be asked, or no account is linked,
   * the entities stay as they are.
   */
  sync(): Promise<void> {
    // One at a time, so an older list never replaces a newer one. Ring can send several
    // events for one device, and one that hasn't started yet is enough for all.
    this.waiting ??= this.last.then(() => {
      this.waiting = undefined;
      return this.syncNow();
    });
    this.last = this.waiting.catch(() => {});
    return this.waiting;
  }

  private syncInBackground() {
    this.sync().catch(error =>
      this.logger.error('Could not update the Ring entities', error),
    );
  }

  private async syncNow() {
    let devices: RingDevice[];
    try {
      devices = await this.ring.listDevices();
    } catch (error) {
      const { name, message } = error as Error;
      if (!EXPECTED_ERRORS.includes(name)) {
        throw error;
      }
      this.logger.warn(`The Ring entities are kept as they are: ${message}`);
      return;
    }
    // More likely a problem at Ring than an account that is linked without devices, and
    // using it would remove every entity.
    if (!devices.length) {
      this.logger.warn('Ring listed no devices, so the entities are kept');
      return;
    }
    const locationKey = this.getProviderName();
    await this.connection!.applyMutation({
      type: 'full',
      entities: devices.map(device => ({
        entity: toEntity(device, this.owner),
        locationKey,
      })),
    });
    this.logger.info(`Provided ${devices.length} Ring entities`);
  }
}
