import { CatalogActivityDeps, createCatalogActivities } from './catalog';
import { CheckoutDeps, createCheckoutActivities } from './checkout';
import { CloudImportDeps, createCloudImportActivities } from './cloudImport';
import { createHelloActivities } from './hello';
import { PublishDeps, createPublishActivities } from './publish';

export type ActivityDeps = CatalogActivityDeps &
  CheckoutDeps &
  CloudImportDeps &
  PublishDeps & {
    /** The queue only this process listens on. */
    ownTaskQueue: string;
  };

export function createActivities(deps: ActivityDeps) {
  return {
    ...createCatalogActivities(deps),
    ...createCheckoutActivities(deps),
    ...createPublishActivities(deps),
    ...createCloudImportActivities(deps),
    ...createHelloActivities(),
    /** Pick a worker: whichever takes this from the shared queue. */
    async getWorkerTaskQueue(): Promise<string> {
      return deps.ownTaskQueue;
    },
  };
}

export type Activities = ReturnType<typeof createActivities>;
