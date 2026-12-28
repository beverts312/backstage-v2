import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';
import { temporalClientServiceRef } from '@beverts312/backstage-plugin-temporal-node';
import { createWorkflowExecuteAction } from './actions/workflowExecute';
import { createWorkflowQueryAction } from './actions/workflowQuery';
import { createWorkflowSignalAction } from './actions/workflowSignal';
import { createWorkflowSignalWithStartAction } from './actions/workflowSignalWithStart';
import { createWorkflowStartAction } from './actions/workflowStart';
import { createWorkflowUpdateAction } from './actions/workflowUpdate';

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
        const deps = { config, temporal };
        actions.addActions(
          createWorkflowStartAction(deps),
          createWorkflowExecuteAction(deps),
          createWorkflowSignalAction(deps),
          createWorkflowSignalWithStartAction(deps),
          createWorkflowQueryAction(deps),
          createWorkflowUpdateAction(deps),
        );
      },
    });
  },
});
