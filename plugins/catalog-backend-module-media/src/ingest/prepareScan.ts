import { LoggerService } from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import { ScmIntegrationRegistry } from '@backstage/integration';
import { createGithubClient } from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  MediaDeriver,
  MediaStore,
  MediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import { IngestConfig } from './config';
import { GitWriter } from './GitWriter';
import { ScanDeriver } from './ScanDeriver';

export interface ScanDeps {
  deriver: MediaDeriver;
  integrations: ScmIntegrationRegistry;
  logger: LoggerService;
  stores: MediaStoresService;
}

/** What a scan works with. Throws if it can't write its YAML. */
export async function prepareScan(
  ingest: IngestConfig,
  deps: ScanDeps,
): Promise<{
  config: IngestConfig;
  store: MediaStore;
  yamlStore?: MediaStore;
  git?: GitWriter;
  deriver?: ScanDeriver;
}> {
  const { deriver, integrations, logger, stores } = deps;
  const { id, writeTo } = ingest;
  const store = await stores.store(ingest.store);
  const target =
    writeTo?.type === 'store' ? await stores.store(writeTo.store) : store;
  if (writeTo && writeTo.type !== 'git') {
    await target.checkWritable().catch(error => {
      // A disk that isn't there now may come back.
      if (error.name !== 'ServiceUnavailableError') {
        throw new InputError(
          `Scan ${id} can't write its YAML: ${error.message}`,
        );
      }
      logger.warn(error.message);
    });
  }
  return {
    config: ingest,
    store,
    ...(writeTo?.type === 'store' && { yamlStore: target }),
    ...(writeTo?.type === 'git' && {
      git: new GitWriter({
        config: ingest,
        target: writeTo,
        createClient: () =>
          createGithubClient({ integrations, repoUrl: writeTo.url }),
        logger,
      }),
    }),
    ...(ingest.derives && {
      deriver: new ScanDeriver({ scanId: id, deriver, logger }),
    }),
  };
}
