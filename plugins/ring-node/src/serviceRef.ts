import {
  coreServices,
  createServiceFactory,
  createServiceRef,
} from '@backstage/backend-plugin-api';
import { createRingService } from './createRingService';
import { RingService } from './types';

/**
 * The Ring service. Backend plugins list it in `deps`; it needs no setup
 * beyond an app in config. The backend of the Ring plugin links the account.
 *
 * @public
 */
export const ringServiceRef = createServiceRef<RingService>({
  id: 'ring.service',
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
        const ring = createRingService({ config, logger });
        lifecycle.addShutdownHook(() => ring.stop());
        return ring;
      },
    }),
});
