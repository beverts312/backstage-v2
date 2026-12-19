import { formatPlanMarkdown, planTitle } from './markdown';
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
      unresolved: [],
    },
    {
      action: 'update',
      path: 'cloud-resources/google/web/function/web-api.yaml',
      key: 'google:api',
      name: 'web-api',
      vendor: 'google',
      type: 'container-service',
      previousType: 'function',
      content: '',
      fields: [
        { field: 'type', before: 'function', after: 'container-service' },
      ],
      unresolved: [],
    },
    {
      action: 'delete',
      path: 'cloud-resources/aws/prod/queue/prod-old.yaml',
      key: 'aws:q',
      name: 'prod-old',
      vendor: 'aws',
      type: 'queue',
    },
  ],
  failedScopes: [
    { vendor: 'cloudflare', scope: 'acct-1', error: 'Unauthorized' },
  ],
  keptFiles: [],
  skipped: [],
  warnings: [],
};

describe('planTitle', () => {
  it('counts the changes', () => {
    expect(planTitle(plan)).toBe(
      'Cloud resources import: prod-clouds (+1 ~1 -1)',
    );
  });
});

describe('formatPlanMarkdown', () => {
  const body = formatPlanMarkdown(plan);

  it('has the totals and a table by vendor and type', () => {
    expect(body).toContain(
      'Cloud resources import for `prod-clouds`: **1** to create, **1** to update, **1** to delete.',
    );
    expect(body).toContain('| aws | bucket | 1 | 0 | 0 |');
    expect(body).toContain('| aws | queue | 0 | 0 | 1 |');
    expect(body).toContain('| google | container-service | 0 | 1 | 0 |');
  });

  it('lists deletions, type changes and failed scopes', () => {
    expect(body).toContain(
      "### Deletions\n\nThese resources weren't found, so their files are deleted.",
    );
    expect(body).toContain(
      '- `cloud-resources/aws/prod/queue/prod-old.yaml` (aws queue)',
    );
    expect(body).toContain(
      '- `cloud-resources/google/web/function/web-api.yaml`: function → container-service',
    );
    expect(body).toContain('- cloudflare `acct-1`: Unauthorized');
  });

  it('has the full plan in a collapsed block', () => {
    expect(body).toMatch(
      /<details>\n<summary>Full plan<\/summary>\n\n```text\nCloud resources import plan for prod-clouds/,
    );
  });

  it('stays under GitHub’s limit', () => {
    const huge: ImportPlan = {
      ...plan,
      changes: Array.from({ length: 5000 }, (_, i) => ({
        ...(plan.changes[0] as any),
        path: `cloud-resources/aws/prod/bucket/bucket-with-a-long-name-${i}.yaml`,
      })),
    };
    const long = formatPlanMarkdown(huge);
    expect(long.length).toBeLessThanOrEqual(65_000);
    expect(long).toContain(
      '(cut: the full plan is too long for a pull request)',
    );
    expect(long).toMatch(
      /<\/details>\n\n_Opened by the cloud resources importer/,
    );
  });

  it('caps long lists', () => {
    const deletes: ImportPlan = {
      ...plan,
      changes: Array.from({ length: 250 }, (_, i) => ({
        ...(plan.changes[2] as any),
        path: `cloud-resources/aws/prod/queue/q${i}.yaml`,
      })),
    };
    const text = formatPlanMarkdown(deletes);
    expect(text).toContain('q199.yaml');
    expect(text).not.toContain('- `cloud-resources/aws/prod/queue/q200.yaml`');
    expect(text).toContain('- … and 50 more (see the full plan)');
  });
});
