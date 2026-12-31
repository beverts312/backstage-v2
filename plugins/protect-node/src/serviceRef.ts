import {
  coreServices,
  createServiceFactory,
  createServiceRef,
} from '@backstage/backend-plugin-api';
import { createProtectService } from './createProtectService';
import { ProtectService } from './types';

/**
 * The Protect service. Backend plugins list it in `deps`; it needs no setup
 * beyond a console in config.
 *
 * @public
 */
export const protectServiceRef = createServiceRef<ProtectService>({
  id: 'protect.service',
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
        const protect = createProtectService({ config, logger });
        lifecycle.addShutdownHook(() => protect.stop());
        return protect;
      },
    }),
});
