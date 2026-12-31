import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import scaffolderBackend from '@backstage/plugin-scaffolder-backend';
import scaffolderGithubModule from '@backstage/plugin-scaffolder-backend-module-github';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import request from 'supertest';
import { parse } from 'yaml';

const folder = resolve(__dirname, '../../../templates/new-bucket');
const read = (path: string) => readFileSync(resolve(folder, path), 'utf8');
const template = parse(read('template.yaml'));

const project = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name: 'google-example-shop' },
  spec: {
    type: 'account',
    owner: 'group:default/platform',
    vendor: 'google',
    accountId: 'example-shop',
  },
};

const few = {
  name: 'example-assets',
  project: 'resource:default/google-example-shop',
  owner: 'group:default/platform',
  region: 'us-central1',
  storageClass: 'STANDARD',
};

describe('new-bucket template', () => {
  let server: Awaited<ReturnType<typeof startTestBackend>>['server'];
  beforeAll(async () => {
    ({ server } = await startTestBackend({
      features: [
        scaffolderBackend,
        scaffolderGithubModule,
        catalogServiceMock.factory({ entities: [project] }),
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
  const dryRun = async (values: object) => {
    const { status, body } = await request(server)
      .post('/api/scaffolder/v2/dry-run')
      .send({
        template,
        values,
        directoryContents: [
          {
            path: 'content/bucket.yaml',
            base64Content: Buffer.from(read('content/bucket.yaml')).toString(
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

  it('writes a bucket with few settings, for a pull request in catalog', async () => {
    const { status, body, files } = await dryRun(few);
    expect(status).toBe(200);
    expect(files).toEqual({
      'google/example-shop/bucket/example-shop-example-assets.yaml': {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Resource',
        metadata: {
          name: 'example-shop-example-assets',
          annotations: { 'cloud-resources.beverts312.io/terraform': 'managed' },
        },
        spec: {
          type: 'bucket',
          owner: 'group:default/platform',
          vendor: 'google',
          externalId: 'example-assets',
          account: 'google-example-shop',
          region: 'us-central1',
          versioning: false,
          publicAccess: false,
          storageClass: 'STANDARD',
        },
      },
    });
    expect(body.output.links[0].url).toBe(
      'github.com?owner=beverts312&repo=catalog',
    );
  });

  it('writes every setting', async () => {
    const lifecycleRules = [
      { action: 'delete', ageDays: 30, prefixes: ['tmp/', 'a "quoted" one/'] },
      {
        action: 'set-storage-class',
        storageClass: 'COLDLINE',
        noncurrentDays: 7,
        newerVersions: 2,
      },
      { action: 'abort-multipart-upload', ageDays: 1 },
    ];
    const cors = [
      {
        origins: ['https://example.com', '*'],
        methods: ['GET', 'PUT'],
        responseHeaders: ['Content-Type'],
        maxAgeSeconds: 0,
      },
    ];
    const { status, files } = await dryRun({
      ...few,
      system: 'system:default/shop',
      description: 'Photos: "all" of them\nand more',
      region: 'eu',
      storageClass: 'NEARLINE',
      versioning: true,
      publicAccess: true,
      labels: [
        { key: 'team', value: 'orders' },
        { key: 'cost', value: '123' },
      ],
      lifecycleRules,
      cors,
    });
    expect(status).toBe(200);
    const [entity] = Object.values(files);
    expect(entity).toMatchObject({
      metadata: { description: 'Photos: "all" of them\nand more' },
      spec: {
        system: 'system:default/shop',
        region: 'eu',
        storageClass: 'NEARLINE',
        versioning: true,
        publicAccess: true,
        labels: { team: 'orders', cost: '123' },
      },
    });
    expect(entity.spec.lifecycleRules).toEqual(lifecycleRules);
    expect(entity.spec.cors).toEqual(cors);
  });

  it('names the entity after the bucket alone when both names are too long', async () => {
    const name = 'a'.repeat(55);
    const { files } = await dryRun({ ...few, name });
    expect(Object.keys(files)).toEqual([
      `google/example-shop/bucket/${name}.yaml`,
    ]);
    expect(Object.values(files)[0].metadata.name).toBe(name);
  });

  it.each([
    [
      'a name that Google refuses',
      { name: 'my-google-bucket' },
      'instance.name',
      'does not match pattern',
    ],
    [
      'no project',
      { project: undefined },
      'instance',
      'requires property "project"',
    ],
    [
      'a lifecycle rule without a condition',
      { lifecycleRules: [{ action: 'delete' }] },
      'instance.lifecycleRules[0]',
      'is of prohibited type',
    ],
  ])('refuses %s', async (_, values, property, message) => {
    const { status, body } = await dryRun({ ...few, ...values });
    expect(status).toBe(400);
    expect(body.errors).toEqual([
      expect.objectContaining({
        property,
        message: expect.stringContaining(message),
      }),
    ]);
  });
});
