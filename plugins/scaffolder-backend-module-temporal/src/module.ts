import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';
import { temporalClientServiceRef } from '@beverts312/backstage-plugin-temporal-node';
import { createWorkflowStartAction } from './actions/workflowStart';

/** Adds the `temporal:*` actions to the scaffolder. @public */
export const scaffolderModuleTemporal = createBackendModule({
  pluginId: 'scaffolder',
  moduleId: 'temporal',
  register(env) {
    env.registerInit({
      deps: {
        actions: scaffolderActionsExtensionPoint,
        config: coreServices.rootConfig,
        temporal: temporalClientServiceRef,
      },
      async init({ actions, config, temporal }) {
        actions.addActions(createWorkflowStartAction({ config, temporal }));
      },
    });
  },
});
