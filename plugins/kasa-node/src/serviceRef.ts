import {
  coreServices,
  createServiceFactory,
  createServiceRef,
} from '@backstage/backend-plugin-api';
import { createKasaService } from './createKasaService';
import { KasaService } from './types';

/**
 * The Kasa service. Backend plugins list it in `deps`; it needs no setup
 * beyond the devices in config.
 *
 * @public
 */
export const kasaServiceRef = createServiceRef<KasaService>({
  id: 'kasa.service',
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
        const kasa = createKasaService({ config, logger });
        lifecycle.addShutdownHook(() => kasa.stop());
        return kasa;
      },
    }),
});
