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

// What the template should write, and the accounts that it writes it for. Terraform's
// own tests check that the modules accept the same files.
const fixtures = {
  google: resolve(__dirname, '../../../terraform/tests/fixtures/new-bucket'),
  aws: resolve(__dirname, '../../../terraform/aws/tests/fixtures/new-bucket'),
};
const fixture = (cloud: keyof typeof fixtures, path: string) =>
  parse(readFileSync(resolve(fixtures[cloud], path), 'utf8'));

const google = {
  cloud: 'google',
  name: 'example-few',
  project: 'resource:default/google-example-shop',
  owner: 'group:default/platform',
  region: 'us-central1',
  storageClass: 'STANDARD',
};

const aws = {
  cloud: 'aws',
  name: 'example-few',
  account: 'resource:default/aws-shop',
  owner: 'group:default/platform',
  awsRegion: 'us-east-1',
};

const both = {
  name: 'example-all',
  system: 'system:default/shop',
  description: 'Photos: "all" of them\nand more',
  versioning: true,
  publicAccess: true,
  media: true,
};
const cors = [
  {
    origins: ['https://example.com', '*'],
    methods: ['GET', 'PUT'],
    responseHeaders: ['Content-Type'],
    maxAgeSeconds: 0,
  },
];

const everyGoogleSetting = {
  ...google,
  ...both,
  region: 'eu',
  storageClass: 'NEARLINE',
  labels: [
    { key: 'team', value: 'orders' },
    { key: 'cost', value: '123' },
  ],
  lifecycleRules: [
    { action: 'delete', ageDays: 30, prefixes: ['tmp/', 'a "quoted" one/'] },
    {
      action: 'set-storage-class',
      storageClass: 'COLDLINE',
      noncurrentDays: 7,
      newerVersions: 2,
    },
    { action: 'abort-multipart-upload', ageDays: 1 },
  ],
  cors,
};

const everyAwsSetting = {
  ...aws,
  ...both,
  awsRegion: 'eu-west-1',
  tags: [
    { key: 'Cost Center', value: 'orders@example.com' },
    { key: 'team:id', value: '123' },
  ],
  awsLifecycleRules: [
    {
      action: 'delete',
      versions: 'current',
      ageDays: 30,
      prefixes: ['tmp/', 'a "quoted" one/'],
    },
    {
      action: 'delete',
      versions: 'old',
      noncurrentDays: 7,
      newerVersions: 2,
    },
    {
      action: 'set-storage-class',
      storageClass: 'STANDARD_IA',
      versions: 'current',
      ageDays: 30,
    },
    { action: 'abort-multipart-upload', ageDays: 1 },
  ],
  cors,
};

/** What is wrong, the values, and the property and message of the error. */
type Refusal = [string, object, string, string];

describe('new-bucket template', () => {
  let server: Awaited<ReturnType<typeof startTestBackend>>['server'];
  beforeAll(async () => {
    ({ server } = await startTestBackend({
      features: [
        scaffolderBackend,
        scaffolderGithubModule,
        catalogServiceMock.factory({
          entities: [
            fixture(
              'google',
              'google/example-shop/account/google-example-shop.yaml',
            ),
            fixture('aws', 'aws/shop/account/aws-shop.yaml'),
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

  it.each([
    [
      'google',
      'few settings',
      google,
      'google/example-shop/bucket/example-shop-example-few.yaml',
    ],
    [
      'google',
      'every setting',
      everyGoogleSetting,
      'google/example-shop/bucket/example-shop-example-all.yaml',
    ],
    ['aws', 'few settings', aws, 'aws/shop/bucket/shop-example-few.yaml'],
    [
      'aws',
      'every setting',
      everyAwsSetting,
      'aws/shop/bucket/shop-example-all.yaml',
    ],
  ] as const)(
    'writes a bucket for %s with %s, for a pull request in catalog',
    async (cloud, _, values, path) => {
      const { status, body, files } = await dryRun(values);
      expect(status).toBe(200);
      expect(files).toEqual({ [path]: fixture(cloud, path) });
      expect(body.output.links[0].url).toBe(
        'github.com?owner=beverts312&repo=catalog',
      );
    },
  );

  it.each([
    ['aws', { ...everyGoogleSetting, ...everyAwsSetting }, everyAwsSetting],
    [
      'google',
      { ...everyAwsSetting, ...everyGoogleSetting },
      everyGoogleSetting,
    ],
  ])(
    'leaves out what was filled in for the other cloud before choosing %s',
    async (_, values, expected) => {
      const { status, files } = await dryRun(values);
      expect(status).toBe(200);
      expect(files).toEqual((await dryRun(expected)).files);
    },
  );

  it('leaves out the days of the versions that were not chosen', async () => {
    const days = { ageDays: 40, noncurrentDays: 50, newerVersions: 3 };
    const { files } = await dryRun({
      ...aws,
      awsLifecycleRules: [
        { action: 'delete', versions: 'current', ...days },
        { action: 'delete', versions: 'old', ...days },
        { action: 'abort-multipart-upload', versions: 'old', ...days },
      ],
    });
    expect(Object.values(files)[0].spec.lifecycleRules).toEqual([
      { action: 'delete', ageDays: 40 },
      { action: 'delete', noncurrentDays: 50, newerVersions: 3 },
      { action: 'abort-multipart-upload', ageDays: 40 },
    ]);
  });

  it.each([
    [
      'google',
      google,
      'google/example-shop/bucket/example-shop-example-few.yaml',
    ],
    ['aws', aws, 'aws/shop/bucket/shop-example-few.yaml'],
  ] as const)(
    'makes a private bucket for %s a media store',
    async (cloud, values, path) => {
      const plain = fixture(cloud, path);
      const { files } = await dryRun({
        ...values,
        media: true,
        mediaStore: '123',
      });
      const entity = files[path];
      expect(entity).toEqual({
        ...plain,
        metadata: {
          ...plain.metadata,
          annotations: {
            ...plain.metadata.annotations,
            'media.beverts312.io/related': 'true',
          },
        },
        spec: { ...plain.spec, media: { store: '123' } },
      });
    },
  );

  it('ignores the store name of a public bucket, and one without media', async () => {
    const store = { mediaStore: 'raw-footage' };
    for (const values of [
      { ...aws, ...store, media: true, publicAccess: true },
      { ...aws, ...store, media: false },
    ]) {
      const { status, files } = await dryRun(values);
      expect(status).toBe(200);
      const [entity] = Object.values(files);
      expect(entity.spec.media).toBeUndefined();
    }
  });

  it.each([
    [google, 'google/example-shop'],
    [aws, 'aws/shop'],
  ])(
    'names the entity after the bucket alone when both names are too long',
    async (values, target) => {
      const name = 'a'.repeat(60);
      const { files } = await dryRun({ ...values, name });
      expect(Object.keys(files)).toEqual([`${target}/bucket/${name}.yaml`]);
      expect(Object.values(files)[0].metadata.name).toBe(name);
    },
  );

  it.each<Refusal>([
    ['no cloud', { cloud: undefined }, 'instance', 'requires property "cloud"'],
    [
      'a name that Google refuses',
      { ...google, name: 'my-google-bucket' },
      'instance.name',
      'does not match pattern',
    ],
    [
      'no project',
      { ...google, project: undefined },
      'instance',
      'requires property "project"',
    ],
    [
      'a lifecycle rule without a condition',
      { ...google, lifecycleRules: [{ action: 'delete' }] },
      'instance.lifecycleRules[0]',
      'is of prohibited type',
    ],
    [
      'a store name that media assets do not take',
      { ...google, media: true, mediaStore: 'raw-' },
      'instance',
      'does not meet dependency required by',
    ],
    [
      'no AWS account',
      { ...aws, account: undefined },
      'instance',
      'requires property "account"',
    ],
    ...['sthree-photos', 'photos-s3alias', 'photos-an', 'my.photos'].map(
      (name): Refusal => [
        `the name ${name} on S3`,
        { ...aws, name },
        'instance.name',
        'does not match pattern',
      ],
    ),
    [
      'a region that S3 does not have',
      { ...aws, awsRegion: 'us' },
      'instance.awsRegion',
      'is not one of enum values',
    ],
    [
      'a tag that AWS keeps for itself',
      { ...aws, tags: [{ key: 'aws:team', value: 'x' }] },
      'instance.tags[0].key',
      'does not match pattern',
    ],
    [
      '* in the headers on S3',
      {
        ...aws,
        cors: [{ origins: ['*'], methods: ['GET'], responseHeaders: ['*'] }],
      },
      'instance.cors[0].responseHeaders[0]',
      'does not match pattern',
    ],
    ...(
      [
        ['without days', { action: 'delete', versions: 'current' }],
        [
          'with only newer versions',
          { action: 'delete', versions: 'old', newerVersions: 2 },
        ],
        [
          'with a storage class of Google',
          {
            action: 'set-storage-class',
            storageClass: 'COLDLINE',
            versions: 'current',
            ageDays: 30,
          },
        ],
        [
          'with too few days for its storage class',
          {
            action: 'set-storage-class',
            storageClass: 'STANDARD_IA',
            versions: 'current',
            ageDays: 29,
          },
        ],
      ] as const
    ).map(
      ([what, rule]): Refusal => [
        `a lifecycle rule on S3 ${what}`,
        { ...aws, awsLifecycleRules: [rule] },
        'instance.awsLifecycleRules[0]',
        'does not meet dependency required by',
      ],
    ),
  ])('refuses %s', async (_, values, property, message) => {
    const { status, body } = await dryRun(values);
    expect(status).toBe(400);
    expect(body.errors[0]).toMatchObject({
      property,
      message: expect.stringContaining(message),
    });
  });
});
