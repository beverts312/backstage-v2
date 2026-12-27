import {
  coreServices,
  createServiceFactory,
  createServiceRef,
} from '@backstage/backend-plugin-api';
import { createGoveeService } from './createGoveeService';
import { GoveeService } from './types';

/**
 * The Govee service. Backend plugins list it in `deps`; it needs no setup
 * beyond `govee.apiKey` in config.
 *
 * @public
 */
export const goveeServiceRef = createServiceRef<GoveeService>({
  id: 'govee.service',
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
        const govee = createGoveeService({ config, logger });
        lifecycle.addShutdownHook(() => govee.stop());
        return govee;
      },
    }),
});
