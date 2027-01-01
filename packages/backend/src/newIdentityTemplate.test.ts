import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import scaffolderBackend from '@backstage/plugin-scaffolder-backend';
import scaffolderGithubModule from '@backstage/plugin-scaffolder-backend-module-github';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import request from 'supertest';
import { parse } from 'yaml';

const folder = resolve(__dirname, '../../../templates/new-identity');
const read = (path: string) => readFileSync(resolve(folder, path), 'utf8');
const template = parse(read('template.yaml'));

// What the template should write, and the project that it writes it for. Terraform's own
// tests check that the module accepts the same files.
const fixtures = resolve(
  __dirname,
  '../../../terraform/google-identities/tests/fixtures/new-identity/google/example-identities',
);
const fixture = (path: string) =>
  parse(readFileSync(resolve(fixtures, path), 'utf8'));
const target = (name: string) =>
  `google/example-identities/identity/example-identities-${name}.yaml`;

const few = { name: 'example-few', owner: 'group:default/platform' };
const all = {
  ...few,
  name: 'example-all',
  system: 'system:default/shop',
  description: 'Runs "all" of it: the API\nand more',
  repos: [
    { repo: 'example/orders', branches: 'one', branch: 'release/1.x' },
    { repo: 'example/Tools.js', branches: 'any', confirmAnyBranch: true },
  ],
  identities: ['resource:default/example-identities-example-few'],
  access: [
    { resource: 'resource:default/shop-assets', level: 'read' },
    {
      resource: 'resource:default/shop-api-key',
      level: 'admin',
      confirmAdmin: true,
    },
  ],
};

describe('new-identity template', () => {
  let server: Awaited<ReturnType<typeof startTestBackend>>['server'];
  beforeAll(async () => {
    const taken = fixture('identity/example-identities-example-few.yaml');
    ({ server } = await startTestBackend({
      features: [
        scaffolderBackend,
        scaffolderGithubModule,
        catalogServiceMock.factory({
          entities: [
            fixture('account/google-identities.yaml'),
            {
              ...taken,
              metadata: {
                ...taken.metadata,
                name: 'example-identities-taken-name',
              },
            },
          ],
        }),
        mockServices.rootConfig.factory({
          // A dry run wants a token, but doesn't use it.
          data: {
            integrations: { github: [{ host: 'github.com', token: 'unused' }] },
          },
        }),
      ],
    }));
  }, 60_000);

  /** Runs every step, except that no pull request is opened. */
  const dryRun = async (values: object, steps = template.spec.steps) => {
    const { status, body } = await request(server)
      .post('/api/scaffolder/v2/dry-run')
      .send({
        template: { ...template, spec: { ...template.spec, steps } },
        values,
        directoryContents: [
          {
            path: 'content/identity.yaml',
            base64Content: Buffer.from(read('content/identity.yaml')).toString(
              'base64',
            ),
          },
        ],
      });
    return {
      status,
      body,
      files: Object.fromEntries(
        (body.directoryContents ?? []).map(
          (file: { path: string; base64Content: string }) => [
            file.path,
            parse(Buffer.from(file.base64Content, 'base64').toString()),
          ],
        ),
      ),
    };
  };

  /** The description that the pull request would get, which a dry run doesn't return. */
  const description = async (values: object) => {
    const steps = template.spec.steps.map((step: any) =>
      step.id === 'pull-request'
        ? {
            ...step,
            action: 'debug:log',
            input: { message: step.input.description },
          }
        : step,
    );
    const { status, body } = await dryRun(values, steps);
    expect(status).toBe(200);
    return body.log.map((entry: any) => entry.body.message).join('\n');
  };

  it.each([
    ['few settings', few],
    ['every setting', all],
  ])('writes an identity with %s', async (_, values) => {
    const { status, body, files } = await dryRun(values);
    expect(status).toBe(200);
    const expected = fixture(`identity/example-identities-${values.name}.yaml`);
    expect(files).toEqual({ [target(values.name)]: expected });
    expect(body.output.links[0].url).toBe(
      'github.com?owner=beverts312&repo=catalog',
    );
  });

  it('leaves out the branch when any branch was chosen after it', async () => {
    const { files } = await dryRun({
      ...few,
      repos: [
        {
          repo: 'example/orders',
          branches: 'any',
          branch: 'main',
          confirmAnyBranch: true,
        },
      ],
    });
    expect(files[target('example-few')].spec.trustedBy).toEqual([
      { github: 'example/orders', anyBranch: true },
    ]);
  });

  it('says how to use the identity, for a workflow or a workload', async () => {
    const text = async (values: object) =>
      (await dryRun(values)).body.output.text[0].content;
    const workflow = await text(all);
    expect(workflow).toContain('google-github-actions/auth');
    expect(workflow).toContain(
      'service_account: example-all@example-identities.iam.gserviceaccount.com',
    );
    const workload = await text(few);
    expect(workload).not.toContain('google-github-actions/auth');
    expect(workload).toContain('Run a workload as it');
  });

  it('does not replace an identity that is in the catalog', async () => {
    const { status, body, files } = await dryRun({
      ...few,
      name: 'taken-name',
    });
    expect(status).not.toBe(200);
    expect(JSON.stringify(body)).toContain('another-name-is-needed/taken-name');
    expect(files).toEqual({});
  });

  const repo = { repo: 'example/orders', branches: 'one', branch: 'main' };
  const access = { resource: 'resource:default/shop-assets', level: 'read' };
  it.each<[string, object, string]>([
    ['a name that is too short', { name: 'api' }, 'instance.name'],
    ['a name that is too long', { name: 'a'.repeat(31) }, 'instance.name'],
    ['a name that ends with a dash', { name: 'orders-' }, 'instance.name'],
    ['no owner', { owner: undefined }, 'instance'],
    [
      'a repo without an owner',
      { repos: [{ ...repo, repo: 'orders' }] },
      'instance.repos[0].repo',
    ],
    [
      'a repo with a wildcard',
      { repos: [{ ...repo, repo: 'example/*' }] },
      'instance.repos[0].repo',
    ],
    [
      'a repo without a branch',
      { repos: [{ ...repo, branch: undefined }] },
      'instance.repos[0]',
    ],
    [
      'a branch with a wildcard',
      { repos: [{ ...repo, branch: 'release/*' }] },
      'instance.repos[0]',
    ],
    [
      'a full ref as the branch',
      { repos: [{ ...repo, branch: 'refs/heads/main' }] },
      'instance.repos[0]',
    ],
    [
      'any branch that is not confirmed',
      { repos: [{ ...repo, branches: 'any' }] },
      'instance.repos[0]',
    ],
    [
      'an unknown level',
      { access: [{ ...access, level: 'owner' }] },
      'instance.access[0].level',
    ],
    [
      'write that is not confirmed',
      { access: [{ ...access, level: 'write' }] },
      'instance.access[0]',
    ],
    [
      'admin that is not confirmed',
      { access: [{ ...access, level: 'admin', confirmAdmin: false }] },
      'instance.access[0]',
    ],
  ])('refuses %s', async (_, values, property) => {
    const { status, body } = await dryRun({ ...few, ...values });
    expect(status).toBe(400);
    expect(body.errors.map((e: any) => e.property)).toContain(property);
  });

  it('lists the trust and access in the pull request', async () => {
    const text = await description(all);
    expect(text).toContain('only on the branch `release/1.x`');
    expect(text).toContain('**any branch, and for pull requests**');
    expect(text).toContain('**admin** on `resource:default/shop-api-key`');
    expect(text).toContain("**Merging doesn't create it.**");
    const none = await description(few);
    expect(none).toContain('- Nobody.');
    expect(none).toContain('- Nothing yet.');
  });
});
