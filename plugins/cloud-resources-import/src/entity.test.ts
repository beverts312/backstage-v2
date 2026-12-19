import { IMPORT_ANNOTATIONS, MappingError, buildEntity } from './entity';
import { createMappingRegistry } from './mappings';
import { allocateEntityNames } from './naming';
import { DiscoveredResource, ResourceMapping } from './types';

const mappings: ResourceMapping[] = [
  { vendor: 'aws', type: 'account', managedFields: ['accountId', 'parent'] },
  { vendor: 'aws', type: 'key', managedFields: ['purpose'] },
  {
    vendor: 'aws',
    type: 'bucket',
    managedFields: ['versioning', 'publicAccess', 'encryptionKey'],
  },
  { vendor: 'aws', type: 'function', managedFields: ['runtime', 'triggers'] },
];

const account: DiscoveredResource = {
  vendor: 'aws',
  type: 'account',
  externalId: '123456789012',
  name: 'prod',
  spec: { accountId: '123456789012' },
};
const key: DiscoveredResource = {
  vendor: 'aws',
  type: 'key',
  externalId: 'arn:aws:kms:us-east-1:123456789012:key/k1',
  name: 'k1',
  accountAlias: 'prod',
  account: { externalId: '123456789012' },
  region: 'us-east-1',
  spec: { purpose: 'encrypt' },
};
const bucket: DiscoveredResource = {
  vendor: 'aws',
  type: 'bucket',
  externalId: 'arn:aws:s3:::orders',
  name: 'orders',
  accountAlias: 'prod',
  account: { externalId: '123456789012' },
  region: 'us-east-1',
  spec: { versioning: true, publicAccess: false },
  references: { encryptionKey: { externalId: key.externalId } },
};

const registry = createMappingRegistry(mappings);
const names = allocateEntityNames([account, key, bucket]);
const options = {
  names,
  registry,
  namespace: 'default',
  configName: 'prod-clouds',
  owned: { owner: 'group:default/orders', system: 'orders' },
};

describe('buildEntity', () => {
  it('builds a valid entity with resolved references', () => {
    const { entity, managedFields, unresolved } = buildEntity(bucket, options);
    expect(entity).toEqual({
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Resource',
      metadata: {
        name: 'prod-orders',
        annotations: {
          [IMPORT_ANNOTATIONS.managedBy]: 'importer',
          [IMPORT_ANNOTATIONS.source]: 'prod-clouds',
        },
      },
      spec: {
        type: 'bucket',
        owner: 'group:default/orders',
        system: 'orders',
        vendor: 'aws',
        externalId: 'arn:aws:s3:::orders',
        account: 'aws-prod',
        region: 'us-east-1',
        versioning: true,
        publicAccess: false,
        encryptionKey: 'prod-k1',
      },
    });
    expect(managedFields).toEqual([
      'type',
      'vendor',
      'externalId',
      'account',
      'region',
      'versioning',
      'publicAccess',
      'encryptionKey',
    ]);
    expect(unresolved).toEqual([]);
  });

  it('leaves out and reports references it cannot resolve', () => {
    const fn: DiscoveredResource = {
      vendor: 'aws',
      type: 'function',
      externalId: 'arn:aws:lambda:us-east-1:123456789012:function:f',
      name: 'f',
      accountAlias: 'prod',
      account: { externalId: 'missing-account' },
      references: {
        triggers: [
          { externalId: bucket.externalId },
          { externalId: 'arn:missing' },
          { externalId: bucket.externalId },
        ],
      },
    };
    const result = buildEntity(fn, {
      ...options,
      names: allocateEntityNames([account, bucket, fn]),
    });
    expect(result.entity.spec).not.toHaveProperty('account');
    expect(result.entity.spec?.triggers).toEqual(['prod-orders']);
    expect(result.unresolved).toEqual([
      { field: 'account', ref: { externalId: 'missing-account' } },
      { field: 'triggers', ref: { externalId: 'arn:missing' } },
    ]);
  });

  it('writes the namespace when it is not the default', () => {
    const { entity } = buildEntity(bucket, { ...options, namespace: 'infra' });
    expect(entity.metadata.namespace).toBe('infra');
  });

  it('rejects fields the mapping does not own', () => {
    expect(() =>
      buildEntity(
        { ...bucket, spec: { ...bucket.spec, engine: 'x' } },
        options,
      ),
    ).toThrow(/not in the mapping's managedFields: engine/);
  });

  it('rejects entities the schema rejects', () => {
    expect(() =>
      buildEntity({ ...bucket, spec: { versioning: 'yes' } }, options),
    ).toThrow(MappingError);
  });

  it('rejects types no provider maps', () => {
    expect(() => buildEntity({ ...bucket, type: 'queue' }, options)).toThrow(
      /no provider has a mapping/,
    );
  });
});
