import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Permission to see the configured Temporal namespaces.
 *
 * @public
 */
export const temporalNamespaceReadPermission = createPermission({
  name: 'temporal.namespace.read',
  attributes: { action: 'read' },
});

/**
 * Permission to see workflow runs, without what went in and came out. That
 * needs {@link temporalWorkflowPayloadReadPermission}.
 *
 * @public
 */
export const temporalWorkflowReadPermission = createPermission({
  name: 'temporal.workflow.read',
  attributes: { action: 'read' },
});

/**
 * Permission to see the inputs, results and custom memo of workflow runs, and
 * the arguments of schedules. These can have secrets in them.
 *
 * @public
 */
export const temporalWorkflowPayloadReadPermission = createPermission({
  name: 'temporal.workflow.payload.read',
  attributes: { action: 'read' },
});

/**
 * Permission to see schedules, without their arguments.
 *
 * @public
 */
export const temporalScheduleReadPermission = createPermission({
  name: 'temporal.schedule.read',
  attributes: { action: 'read' },
});

/**
 * Permission to pause, unpause and trigger schedules. That starts workflows,
 * which may change other systems.
 *
 * @public
 */
export const temporalScheduleControlPermission = createPermission({
  name: 'temporal.schedule.control',
  attributes: { action: 'update' },
});

/**
 * All permissions defined by the Temporal plugin.
 *
 * @public
 */
export const temporalPermissions = [
  temporalNamespaceReadPermission,
  temporalWorkflowReadPermission,
  temporalWorkflowPayloadReadPermission,
  temporalScheduleReadPermission,
  temporalScheduleControlPermission,
];
