import { getTemporalWorker } from './entity';

const entity = (annotations?: Record<string, string>) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: { name: 'worker', annotations },
});

describe('getTemporalWorker', () => {
  it('reads the annotations', () => {
    expect(
      getTemporalWorker(
        entity({
          'temporal.io/namespace': 'default',
          'temporal.io/task-queue': 'infra',
          'temporal.io/workflow-types': 'provision, rename,,provision ',
        }),
      ),
    ).toEqual({
      namespace: 'default',
      taskQueue: 'infra',
      workflowTypes: ['provision', 'rename'],
    });
  });

  it('needs a namespace and a task queue, but no workflow types', () => {
    expect(getTemporalWorker(entity())).toBeUndefined();
    expect(
      getTemporalWorker(entity({ 'temporal.io/namespace': 'default' })),
    ).toBeUndefined();
    expect(
      getTemporalWorker(
        entity({
          'temporal.io/namespace': 'default',
          'temporal.io/task-queue': 'infra',
        }),
      ),
    ).toEqual({ namespace: 'default', taskQueue: 'infra', workflowTypes: [] });
  });
});
