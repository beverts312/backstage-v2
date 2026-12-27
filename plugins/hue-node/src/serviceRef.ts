import {
  coreServices,
  createServiceFactory,
  createServiceRef,
} from '@backstage/backend-plugin-api';
import { createHueService } from './createHueService';
import { HueService } from './types';

/**
 * The Hue service. Backend plugins list it in `deps`; it needs no setup
 * beyond `hue.bridges` in config.
 *
 * @public
 */
export const hueServiceRef = createServiceRef<HueService>({
  id: 'hue.service',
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
        const hue = createHueService({ config, logger });
        lifecycle.addShutdownHook(() => hue.stop());
        return hue;
      },
    }),
});
