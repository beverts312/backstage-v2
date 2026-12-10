import { Entity } from '@backstage/catalog-model';
import { getCloudResourceSpec, isCloudResource } from './entity';

const resource = (spec: Entity['spec'], kind = 'Resource'): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name: 'x' },
  spec,
});

describe('isCloudResource', () => {
  it('accepts a Resource with an allow-listed type', () => {
    expect(isCloudResource(resource({ type: 'database' }))).toBe(true);
  });

  it('rejects other types, kinds and missing specs', () => {
    expect(isCloudResource(resource({ type: 'website' }))).toBe(false);
    expect(isCloudResource(resource({ type: 'database' }, 'Component'))).toBe(
      false,
    );
    expect(isCloudResource(resource({}))).toBe(false);
    expect(
      isCloudResource({ ...resource({}), spec: undefined } as Entity),
    ).toBe(false);
  });
});

describe('getCloudResourceSpec', () => {
  it('returns undefined for entities that are not cloud resources', () => {
    expect(getCloudResourceSpec(resource({ type: 'website' }))).toBeUndefined();
  });

  it('returns the parsed spec, with refs normalised', () => {
    const result = getCloudResourceSpec(
      resource({
        type: 'database',
        owner: 'team-orders',
        vendor: 'aws',
        account: 'aws-prod',
        engine: 'postgres',
        highAvailability: true,
      }),
    );
    expect(result).toEqual({
      success: true,
      data: expect.objectContaining({
        type: 'database',
        account: 'resource:default/aws-prod',
        engine: 'postgres',
        owner: 'team-orders',
      }),
    });
  });

  it('returns the error when a field is invalid', () => {
    const result = getCloudResourceSpec(
      resource({ type: 'subnet', visibility: 'hidden' }),
    );
    expect(result?.success).toBe(false);
  });
});
