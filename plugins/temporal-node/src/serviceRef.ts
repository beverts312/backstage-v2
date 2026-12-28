import {
  coreServices,
  createServiceFactory,
  createServiceRef,
} from '@backstage/backend-plugin-api';
import { createTemporalClientService } from './createTemporalClientService';
import { TemporalClientService } from './types';

/**
 * The Temporal client service. Backend plugins list it in `deps`; it needs no
 * setup beyond `temporal.connections` in config.
 *
 * @public
 */
export const temporalClientServiceRef = createServiceRef<TemporalClientService>(
  {
    id: 'temporal.client',
    scope: 'root',
    defaultFactory: async service =>
      createServiceFactory({
        service,
        deps: {
          config: coreServices.rootConfig,
          logger: coreServices.rootLogger,
          lifecycle: coreServices.rootLifecycle,
        },
        factory: deps => createTemporalClientService(deps),
      }),
  },
);
