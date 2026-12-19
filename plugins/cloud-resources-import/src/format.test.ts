import { formatPlan, isEmptyPlan, summarizePlan } from './format';
import { ImportPlan } from './plan';

const plan: ImportPlan = {
  configName: 'prod-clouds',
  changes: [
    {
      action: 'create',
      path: 'cloud-resources/aws/prod/bucket/prod-orders.yaml',
      key: 'aws:arn:aws:s3:::orders',
      name: 'prod-orders',
      vendor: 'aws',
      type: 'bucket',
      content: '',
      unresolved: [{ field: 'encryptionKey', ref: { externalId: 'arn:key' } }],
    },
    {
      action: 'update',
      path: 'cloud-resources/aws/prod/function/prod-api.yaml',
      key: 'aws:arn:api',
      name: 'prod-api',
      vendor: 'aws',
      type: 'container-service',
      previousType: 'function',
      content: '',
      fields: [
        { field: 'type', before: 'function', after: 'container-service' },
        { field: 'runtime', before: 'nodejs22.x' },
      ],
      unresolved: [],
    },
    {
      action: 'delete',
      path: 'cloud-resources/cloudflare/main/queue/main-old.yaml',
      key: 'cloudflare:q1',
      name: 'main-old',
      vendor: 'cloudflare',
      type: 'queue',
    },
  ],
  failedScopes: [{ vendor: 'aws', scope: 'eu-west-1', error: 'AccessDenied' }],
  keptFiles: [],
  skipped: [],
  warnings: ['aws:x is in more than one file'],
};

describe('summarizePlan', () => {
  it('counts changes by vendor and type', () => {
    expect(summarizePlan(plan)).toEqual([
      { vendor: 'aws', type: 'bucket', create: 1, update: 0, delete: 0 },
      {
        vendor: 'aws',
        type: 'container-service',
        create: 0,
        update: 1,
        delete: 0,
      },
      { vendor: 'cloudflare', type: 'queue', create: 0, update: 0, delete: 1 },
    ]);
  });
});

describe('formatPlan', () => {
  it('lists each change with its field changes', () => {
    expect(formatPlan(plan)).toBe(
      `Cloud resources import plan for prod-clouds: 1 to create, 1 to update, 1 to delete.

+ cloud-resources/aws/prod/bucket/prod-orders.yaml (aws bucket arn:aws:s3:::orders)
    ! encryptionKey: arn:key isn't in this run or the repo, so it is left out
~ cloud-resources/aws/prod/function/prod-api.yaml (aws container-service arn:api)
    type: "function" -> "container-service"
    runtime: "nodejs22.x" -> (none)
- cloud-resources/cloudflare/main/queue/main-old.yaml (cloudflare queue q1)

Failed scopes (nothing of these vendors is deleted):
  aws eu-west-1: AccessDenied

Warnings:
  aws:x is in more than one file
`,
    );
  });

  it('says when there is nothing to do', () => {
    const empty = { ...plan, changes: [], failedScopes: [], warnings: [] };
    expect(isEmptyPlan(empty)).toBe(true);
    expect(formatPlan(empty)).toBe(
      'Cloud resources import plan for prod-clouds: 0 to create, 0 to update, 0 to delete.\n',
    );
  });
});
