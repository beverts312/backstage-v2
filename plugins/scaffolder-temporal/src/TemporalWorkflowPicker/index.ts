import { createFormField } from '@backstage/plugin-scaffolder-react/alpha';
import { TemporalWorkflowPicker } from './TemporalWorkflowPicker';
import { fieldSchema, validateWorkflow } from './schema';

export const temporalWorkflowPicker = createFormField({
  name: 'TemporalWorkflowPicker',
  component: TemporalWorkflowPicker,
  schema: fieldSchema,
  validation: validateWorkflow,
});
