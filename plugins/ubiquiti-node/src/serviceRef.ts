import {
  coreServices,
  createServiceFactory,
  createServiceRef,
} from '@backstage/backend-plugin-api';
import { createUbiquitiService } from './createUbiquitiService';
import { UbiquitiService } from './types';

/**
 * The Ubiquiti service. Backend plugins list it in `deps`; it needs no setup
 * beyond `ubiquiti.consoles` in config.
 *
 * @public
 */
export const ubiquitiServiceRef = createServiceRef<UbiquitiService>({
  id: 'ubiquiti.service',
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
        const ubiquiti = createUbiquitiService({ config, logger });
        lifecycle.addShutdownHook(() => ubiquiti.stop());
        return ubiquiti;
      },
    }),
});
