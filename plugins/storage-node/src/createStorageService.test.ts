import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts';
import { fromTemporaryCredentials } from '@aws-sdk/credential-providers';
import { ConfigReader } from '@backstage/config';
import * as gcsNode from '@beverts312/backstage-plugin-gcs-node';
import * as s3Node from '@beverts312/backstage-plugin-s3-node';
import { mockClient } from 'aws-sdk-client-mock';
import { generateKeyPairSync } from 'crypto';
import { createStorageService } from './createStorageService';

jest.mock('@beverts312/backstage-plugin-s3-node', () => ({
  ...jest.requireActual('@beverts312/backstage-plugin-s3-node'),
  createS3Bucket: jest.fn(options => ({ name: options.name })),
}));
jest.mock('@beverts312/backstage-plugin-gcs-node', () => ({
  ...jest.requireActual('@beverts312/backstage-plugin-gcs-node'),
  createGcsBucket: jest.fn(options => ({ name: options.name })),
}));
jest.mock('@aws-sdk/credential-providers', () => ({
  ...jest.requireActual('@aws-sdk/credential-providers'),
  fromTemporaryCredentials: jest.fn(() => 'assumed'),
}));
const assumeRole = fromTemporaryCredentials as jest.Mock;
const createS3Bucket = s3Node.createS3Bucket as jest.Mock;
const createGcsBucket = gcsNode.createGcsBucket as jest.Mock;

const OWN = '111111111111';
const OTHER = '222222222222';
const key = { accessKeyId: 'id', secretAccessKey: 'secret' };
const sts = mockClient(STSClient);

const create = (storage: object = {}) =>
  createStorageService({
    config: new ConfigReader({ storage: storage as any }),
  });

beforeEach(() => {
  jest.clearAllMocks();
  sts.reset();
  sts
    .on(GetCallerIdentityCommand)
    .resolves({ Account: OWN, Arn: `arn:aws:iam::${OWN}:user/backstage` });
});

describe('buckets on AWS', () => {
  it('uses its own credentials in its own account', async () => {
    const storage = create({ aws: { credentials: key }, maxUploadBytes: 5 });
    await storage.connect({
      vendor: 'aws',
      bucket: 'files',
      accountId: OWN,
      region: 'eu-west-1',
    });
    expect(createS3Bucket).toHaveBeenCalledWith({
      name: 'files',
      region: 'eu-west-1',
      credentials: key,
      expectedBucketOwner: OWN,
      maxBytes: 5,
    });
    expect(assumeRole).not.toHaveBeenCalled();
  });

  it('assumes a role in another, limited to the one bucket', async () => {
    const storage = create({ aws: { credentials: key, role: 'Browser' } });
    const target = {
      vendor: 'aws',
      bucket: 'files',
      accountId: OTHER,
    } as const;
    const bucket = await storage.connect(target);
    expect(await storage.connect(target)).toBe(bucket);
    expect(createS3Bucket).toHaveBeenCalledTimes(1);

    expect(createS3Bucket.mock.calls[0][0]).toMatchObject({
      credentials: 'assumed',
      expectedBucketOwner: OTHER,
      region: 'us-east-1',
    });
    const { masterCredentials, params } = assumeRole.mock.calls[0][0];
    expect(masterCredentials).toEqual(key);
    expect(params.RoleArn).toBe(`arn:aws:iam::${OTHER}:role/Browser`);
    const { Statement } = JSON.parse(params.Policy);
    expect(
      Statement.filter((s: any) => s.Action[0].startsWith('s3:')).map(
        (s: any) => s.Resource,
      ),
    ).toEqual(['arn:aws:s3:::files', 'arn:aws:s3:::files/*']);
  });

  it('needs the account', async () => {
    await expect(
      create().connect({ vendor: 'aws', bucket: 'files' }),
    ).rejects.toThrow('AWS account');
  });

  it('tries again after it could not find out who it is', async () => {
    sts.reset();
    sts
      .on(GetCallerIdentityCommand)
      .rejectsOnce(new Error('offline'))
      .resolves({ Account: OWN });
    const storage = create({ aws: { credentials: key } });
    const target = { vendor: 'aws', bucket: 'files', accountId: OWN } as const;
    await expect(storage.connect(target)).rejects.toThrow('offline');
    await expect(storage.connect(target)).resolves.toBeDefined();
  });
});

it('uses its own key for buckets on Google Cloud, and not that of gcs', async () => {
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  const storage = create({
    google: {
      credentials: { client_email: 'a@example.com', private_key: privateKey },
    },
  });
  await storage.connect({ vendor: 'google', bucket: 'files' });
  expect(createGcsBucket).toHaveBeenCalledWith({
    name: 'files',
    credentials: { clientEmail: 'a@example.com', privateKey },
    maxBytes: 100 * 1024 * 1024,
  });

  const other = createStorageService({
    config: new ConfigReader({ gcs: { credentials: 'not for this' } }),
  });
  await other.connect({ vendor: 'google', bucket: 'files' });
  expect(createGcsBucket.mock.calls[1][0].credentials).toBeUndefined();
});

it.each([
  [{ maxUploadBytes: 0 }, 'storage.maxUploadBytes'],
  [{ aws: { role: 'arn:aws:iam::1:role/x' } }, 'storage.aws.role'],
  [{ google: { credentials: 'nope' } }, 'storage.google.credentials'],
])('refuses the config %j', (config, path) => {
  expect(() => create(config)).toThrow(path);
});
