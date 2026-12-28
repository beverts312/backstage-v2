import { createFrontendPlugin } from '@backstage/frontend-plugin-api';
import { FormFieldBlueprint } from '@backstage/plugin-scaffolder-react/alpha';

/** `ui:field: TemporalWorkflowPicker`. Attaches itself to the scaffolder. */
export const temporalWorkflowPicker = FormFieldBlueprint.make({
  name: 'temporal-workflow-picker',
  params: {
    field: () =>
      import('./TemporalWorkflowPicker').then(m => m.temporalWorkflowPicker),
  },
});

/**
 * Frontend plugin with the scaffolder's Temporal fields.
 *
 * @public
 */
export const scaffolderTemporalPlugin = createFrontendPlugin({
  pluginId: 'scaffolder-temporal',
  info: { packageJson: () => import('../package.json') },
  extensions: [temporalWorkflowPicker],
});
