import { Entity } from '@backstage/catalog-model';
import { CloudResourcesProcessor } from './CloudResourcesProcessor';

describe('CloudResourcesProcessor', () => {
  const processor = new CloudResourcesProcessor();

  it('has a name', () => {
    expect(processor.getProcessorName()).toBe('CloudResourcesProcessor');
  });

  it('passes entities through unchanged', async () => {
    const entity: Entity = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Resource',
      metadata: { name: 'orders-db' },
      spec: { type: 'database', owner: 'team-orders', vendor: 'aws' },
    };

    await expect(processor.preProcessEntity(entity)).resolves.toBe(entity);
  });
});
