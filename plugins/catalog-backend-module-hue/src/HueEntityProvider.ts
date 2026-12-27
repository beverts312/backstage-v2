import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import {
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import { HueService } from '@beverts312/backstage-plugin-hue-node';
import { toEntities } from './toEntities';

/** Adding a light or moving rooms around gives several events in a row. */
const SETTLE_MS = 2_000;

/**
 * Provides an entity for every device, room and zone on one bridge. There is
 * one of these for each bridge, so that one being offline does not matter to
 * the entities of the others.
 *
 * @public
 */
export class HueEntityProvider implements EntityProvider {
  private readonly bridge: string;
  private readonly hue: HueService;
  private readonly logger: LoggerService;
  private readonly owner: string;
  private readonly taskRunner: SchedulerServiceTaskRunner;
  private readonly settleMs: number;
  private connection?: EntityProviderConnection;
  private unsubscribe?: () => void;
  private timer?: NodeJS.Timeout;
  private last: Promise<void> = Promise.resolve();

  constructor(options: {
    bridge: string;
    hue: HueService;
    logger: LoggerService;
    owner: string;
    taskRunner: SchedulerServiceTaskRunner;
    /** How long to wait for more changes after one. */
    settleMs?: number;
  }) {
    this.bridge = options.bridge;
    this.hue = options.hue;
    this.logger = options.logger.child({ target: this.getProviderName() });
    this.owner = options.owner;
    this.taskRunner = options.taskRunner;
    this.settleMs = options.settleMs ?? SETTLE_MS;
  }

  getProviderName() {
    return `hue:${this.bridge}`;
  }

  async connect(connection: EntityProviderConnection) {
    this.connection = connection;
    this.unsubscribe = this.hue.subscribe(event => {
      // Not `state`: the entities don't say whether a light is on.
      if (event.type === 'resources' && event.bridge === this.bridge) {
        this.syncSoon();
      }
    });
    // The schedule may not be due for a while after a restart.
    this.syncSoon();
    await this.taskRunner.run({
      id: `${this.getProviderName()}:sync`,
      fn: () => this.sync(),
    });
  }

  stop() {
    this.unsubscribe?.();
    clearTimeout(this.timer);
  }

  /**
   * Makes the catalog match the bridge. If the bridge can't be read, the
   * entities stay as they are.
   */
  sync(): Promise<void> {
    // One at a time, so an older list never replaces a newer one.
    const next = this.last.then(() => this.syncNow());
    this.last = next.catch(() => {});
    return next;
  }

  private syncSoon() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.sync().catch(error =>
        this.logger.error('Could not update the Hue entities', error),
      );
    }, this.settleMs);
    this.timer.unref();
  }

  private async syncNow() {
    let resources;
    try {
      resources = await this.hue.listResources(this.bridge);
    } catch (error) {
      if ((error as Error).name !== 'ServiceUnavailableError') {
        throw error;
      }
      this.logger.info('The bridge is offline, so its entities are kept');
      return;
    }
    // A bridge always lists itself. If not, the list can't be complete, and
    // using it would remove entities.
    if (!resources.some(({ type }) => type === 'bridge')) {
      this.logger.warn(
        'The bridge gave an incomplete list, so its entities are kept',
      );
      return;
    }
    const locationKey = this.getProviderName();
    await this.connection!.applyMutation({
      type: 'full',
      entities: toEntities(resources, this.owner).map(entity => ({
        entity,
        locationKey,
      })),
    });
    this.logger.info(`Provided ${resources.length} Hue entities`);
  }
}
