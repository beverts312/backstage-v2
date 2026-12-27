import {
  AuthService,
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import {
  CatalogService,
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import {
  getUbiquitiSiteEntityRef,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import {
  UbiquitiAssociations,
  UbiquitiService,
} from '@beverts312/backstage-plugin-ubiquiti-node';
import { SiteInventory, toEntities } from './toEntities';

/**
 * Provides an entity for every site, router, switch and access point of one
 * console, and associates the entities in each site's associations file with
 * the site. There is one of these for each console, so that one being offline
 * does not matter to the entities of the others.
 *
 * @public
 */
export class UbiquitiEntityProvider implements EntityProvider {
  private readonly options;
  private readonly logger: LoggerService;
  private connection?: EntityProviderConnection;
  private last: Promise<void> = Promise.resolve();

  /** What the console had when it was last read. */
  private inventory?: SiteInventory[];
  /** The refs in each site's last valid file, by the site's ref. */
  private readonly associated = new Map<string, string[]>();
  /** `associated`, as it was last written to the catalog. */
  private written?: string;

  constructor(options: {
    console: string;
    ubiquiti: UbiquitiService;
    /** Reads the associations files. Without it, there are none. */
    readAssociations?: () => Promise<UbiquitiAssociations>;
    catalog: CatalogService;
    auth: AuthService;
    logger: LoggerService;
    owner: string;
    taskRunner: SchedulerServiceTaskRunner;
    associationsTaskRunner: SchedulerServiceTaskRunner;
  }) {
    this.options = options;
    this.logger = options.logger.child({ target: this.getProviderName() });
  }

  getProviderName() {
    return `ubiquiti:${this.options.console}`;
  }

  async connect(connection: EntityProviderConnection) {
    this.connection = connection;
    const { taskRunner, associationsTaskRunner } = this.options;
    await taskRunner.run({
      id: `${this.getProviderName()}:sync`,
      fn: () => this.sync(),
    });
    await associationsTaskRunner.run({
      id: `${this.getProviderName()}:sync-associations`,
      fn: () => this.syncAssociations(),
    });
  }

  /**
   * Makes the catalog match the console. If the console can't be read, the
   * entities stay as they are.
   */
  sync(): Promise<void> {
    return this.enqueue(() => this.syncNow());
  }

  /**
   * Updates only which entities are associated with the sites, without
   * reading the console. If the console could not be read since the backend
   * started, this tries that again.
   */
  syncAssociations(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.inventory) {
        await this.syncNow();
        return;
      }
      await this.loadAssociations(this.inventory);
      if (this.written !== this.associationsKey()) {
        await this.write(this.inventory);
      }
    });
  }

  /** One at a time, so something older never replaces something newer. */
  private enqueue(work: () => Promise<void>): Promise<void> {
    const next = this.last.then(work);
    this.last = next.catch(() => {});
    return next;
  }

  private async syncNow() {
    let inventory: SiteInventory[];
    try {
      inventory = await this.readInventory();
    } catch (error) {
      this.logger.warn(
        `The entities are kept as they are. ${(error as Error).message}`,
      );
      return;
    }
    await this.loadAssociations(inventory);
    this.inventory = inventory;
    await this.write(inventory);
  }

  private async readInventory(): Promise<SiteInventory[]> {
    const { console: name, ubiquiti } = this.options;
    const sites = await ubiquiti.listSites(name);
    // A console always has a site. If not, the list can't be complete, and
    // using it would remove every entity.
    if (sites.length === 0) {
      throw new Error(`The UniFi console '${name}' gave no sites`);
    }
    return Promise.all(
      sites.map(async site => ({
        site,
        devices: await ubiquiti.listDevices(site),
      })),
    );
  }

  /** Updates `associated`. What can't be read stays as it was. */
  private async loadAssociations(inventory: SiteInventory[]) {
    const { readAssociations } = this.options;
    if (!readAssociations) {
      return;
    }
    let associations: UbiquitiAssociations | undefined;
    try {
      associations = await readAssociations();
    } catch (error) {
      this.logger.error(
        `Could not read the associations files, so the associations are kept as they are. ${
          (error as Error).message
        }`,
      );
    }
    for (const { site } of inventory) {
      const siteRef = getUbiquitiSiteEntityRef(site);
      let refs: string[] | undefined;
      try {
        refs = associations?.forSite(site).map(({ ref }) => ref);
      } catch (error) {
        this.logger.error(
          `The associations of ${siteRef} are kept as they are. ${
            (error as Error).message
          }`,
        );
      }
      // After a restart, the catalog still knows the last good ones.
      refs ??=
        this.associated.get(siteRef) ?? (await this.readFromCatalog(site));
      this.associated.set(siteRef, [...refs].sort());
    }
  }

  private async readFromCatalog(site: UbiquitiSiteRef): Promise<string[]> {
    const { auth, catalog } = this.options;
    const entity = await catalog.getEntityByRef(
      getUbiquitiSiteEntityRef(site),
      { credentials: await auth.getOwnServiceCredentials() },
    );
    return (entity?.spec?.dependencyOf as string[] | undefined) ?? [];
  }

  private associationsKey() {
    return JSON.stringify([...this.associated]);
  }

  private async write(inventory: SiteInventory[]) {
    const { owner } = this.options;
    const locationKey = this.getProviderName();
    const entities = inventory.flatMap(entry =>
      toEntities(entry, {
        owner,
        associated:
          this.associated.get(getUbiquitiSiteEntityRef(entry.site)) ?? [],
      }),
    );
    // The catalog itself leaves out the ones that did not change.
    await this.connection!.applyMutation({
      type: 'full',
      entities: entities.map(entity => ({ entity, locationKey })),
    });
    this.written = this.associationsKey();
    this.logger.info(`Provided ${entities.length} Ubiquiti entities`);
  }
}
