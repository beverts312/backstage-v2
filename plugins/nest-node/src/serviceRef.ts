import {
  coreServices,
  createServiceFactory,
  createServiceRef,
} from '@backstage/backend-plugin-api';
import { createNestService } from './createNestService';
import { NestService } from './types';

/**
 * The Nest service. Backend plugins list it in `deps`; it needs no setup
 * beyond an account in config.
 *
 * @public
 */
export const nestServiceRef = createServiceRef<NestService>({
  id: 'nest.service',
  scope: 'root',
  defaultFactory: async service =>
    createServiceFactory({
      service,
      deps: {
        config: coreServices.rootConfig,
        logger: coreServices.rootLogger,
        lifecycle: coreServices.rootLifecycle,
      },
      factory({ config, logger, lifecycle }) {
        const nest = createNestService({ config, logger });
        lifecycle.addShutdownHook(() => nest.stop());
        return nest;
      },
    }),
});
