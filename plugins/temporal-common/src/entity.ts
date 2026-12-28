import { Entity } from '@backstage/catalog-model';

/** The Temporal namespace that a component's worker runs in. @public */
export const TEMPORAL_NAMESPACE_ANNOTATION = 'temporal.io/namespace';

/** The task queue that a component's worker listens on. @public */
export const TEMPORAL_TASK_QUEUE_ANNOTATION = 'temporal.io/task-queue';

/** The workflow types that a component's worker has, with commas. @public */
export const TEMPORAL_WORKFLOW_TYPES_ANNOTATION = 'temporal.io/workflow-types';

/** A Temporal worker, as an entity describes it. @public */
export interface TemporalWorker {
  namespace: string;
  taskQueue: string;
  /** Without repeats, in the order of the annotation. */
  workflowTypes: string[];
}

/**
 * The Temporal worker that an entity runs, if its annotations say so.
 *
 * @public
 */
export function getTemporalWorker(entity: Entity): TemporalWorker | undefined {
  const read = (name: string) =>
    entity.metadata.annotations?.[name]?.trim() ?? '';
  const namespace = read(TEMPORAL_NAMESPACE_ANNOTATION);
  const taskQueue = read(TEMPORAL_TASK_QUEUE_ANNOTATION);
  if (!namespace || !taskQueue) {
    return undefined;
  }
  const types = read(TEMPORAL_WORKFLOW_TYPES_ANNOTATION)
    .split(',')
    .map(type => type.trim())
    .filter(Boolean);
  return { namespace, taskQueue, workflowTypes: [...new Set(types)] };
}
