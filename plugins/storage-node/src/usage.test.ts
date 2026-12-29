import {
  CloudWatchClient,
  GetMetricDataCommand,
} from '@aws-sdk/client-cloudwatch';
import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts';
import { fromTemporaryCredentials } from '@aws-sdk/credential-providers';
import { ConfigReader } from '@backstage/config';
import { mockClient } from 'aws-sdk-client-mock';
import { GoogleAuth } from 'google-auth-library';
import { createStorageService } from './createStorageService';

jest.mock('@aws-sdk/credential-providers', () => ({
  ...jest.requireActual('@aws-sdk/credential-providers'),
  fromTemporaryCredentials: jest.fn(() => async () => ({
    accessKeyId: 'a',
    secretAccessKey: 'b',
  })),
}));

const GIB = 1024 ** 3;
const OWN = '111111111111';
const OTHER = '222222222222';
const today = new Date('2026-12-02T00:00:00Z');
const yesterday = new Date('2026-12-01T00:00:00Z');

const create = (storage: object = {}) =>
  createStorageService({
    config: new ConfigReader({
      storage: {
        aws: { credentials: { accessKeyId: 'id', secretAccessKey: 's' } },
        ...storage,
      },
    }),
  });

describe('the usage of buckets on AWS', () => {
  const sts = mockClient(STSClient);
  const cloudWatch = mockClient(CloudWatchClient);
  const target = {
    vendor: 'aws',
    bucket: 'files',
    accountId: OTHER,
    region: 'us-east-2',
  } as const;

  /** Reports sizes by storage type, the newest first. */
  const report = (sizes: Record<string, Array<[Date, number]>>) =>
    cloudWatch.on(GetMetricDataCommand).callsFake(input => ({
      MetricDataResults: input.MetricDataQueries.map((query: any) => {
        const found = sizes[query.MetricStat.Metric.Dimensions[1].Value] ?? [];
        return {
          Id: query.Id,
          Timestamps: found.map(([time]) => time),
          Values: found.map(([, bytes]) => bytes),
        };
      }),
    }));

  beforeEach(() => {
    jest.clearAllMocks();
    sts.reset();
    cloudWatch.reset();
    sts
      .on(GetCallerIdentityCommand)
      .resolves({ Account: OWN, Arn: `arn:aws:iam::${OWN}:user/backstage` });
  });

  it('adds up the latest sizes, with their cost', async () => {
    report({
      StandardStorage: [
        [today, 100 * GIB],
        [yesterday, 90 * GIB],
      ],
      GlacierStorage: [[today, 1000 * GIB]],
      GlacierS3ObjectOverhead: [[today, 10 * GIB]],
      // Nothing is left there.
      StandardIAStorage: [[yesterday, 50 * GIB]],
    });
    const usage = await create().getUsage(target);
    expect(usage).toEqual({
      reportedAt: today.toISOString(),
      bytes: 1110 * GIB,
      classes: [
        {
          storageClass: 'GLACIER',
          bytes: 1000 * GIB,
          monthlyCost: expect.closeTo(3.6),
        },
        {
          storageClass: 'STANDARD',
          bytes: 110 * GIB,
          monthlyCost: expect.closeTo(2.53),
        },
      ],
      monthlyCost: expect.closeTo(6.13),
    });
  });

  it('assumes a role in another account that can only read metrics', async () => {
    report({});
    const storage = create();
    expect(await storage.getUsage(target)).toEqual({ bytes: 0, classes: [] });
    await storage.getUsage({ ...target, bucket: 'more' });
    expect(fromTemporaryCredentials).toHaveBeenCalledTimes(1);
    const { params } = (fromTemporaryCredentials as jest.Mock).mock.calls[0][0];
    expect(
      JSON.parse(params.Policy).Statement.flatMap((s: any) => s.Action),
    ).toEqual(['cloudwatch:GetMetricData']);
  });

  it('uses prices from the config, and has no cost without one', async () => {
    report({ StandardStorage: [[today, 10 * GIB]] });
    const europe = { ...target, region: 'eu-west-1' };
    const unknown = await create().getUsage(europe);
    expect(unknown.bytes).toBe(10 * GIB);
    expect(unknown).not.toHaveProperty('monthlyCost');

    const prices = [
      { vendor: 'aws', region: 'eu-west-1', usdPerGiBMonth: { STANDARD: 0.5 } },
    ];
    const known = await create({ prices }).getUsage(europe);
    expect(known.monthlyCost).toBeCloseTo(5);
  });
});

describe('the usage of buckets on Google Cloud', () => {
  const target = {
    vendor: 'google',
    bucket: 'files',
    accountId: 'my-project',
  } as const;
  const series = (storage_class: string, type: string, bytes: number) => ({
    metric: { labels: { storage_class, type } },
    resource: { labels: { location: 'US' } },
    points: [
      {
        interval: { endTime: today.toISOString() },
        value: { doubleValue: bytes },
      },
    ],
  });
  let request: jest.SpyInstance;
  beforeEach(() => {
    request = jest.spyOn(GoogleAuth.prototype, 'request');
  });
  afterEach(() => request.mockRestore());

  it('adds up all types by class, with prices of the location', async () => {
    request
      .mockResolvedValueOnce({
        data: {
          timeSeries: [series('MULTI_REGIONAL', 'live-object', 60 * GIB)],
          nextPageToken: 'next',
        },
      })
      .mockResolvedValueOnce({
        data: {
          timeSeries: [
            series('STANDARD', 'noncurrent-object', 40 * GIB),
            series('NEARLINE', 'live-object', 10 * GIB),
          ],
        },
      });
    const usage = await create().getUsage(target);
    expect(usage.classes).toEqual([
      {
        storageClass: 'STANDARD',
        bytes: 100 * GIB,
        monthlyCost: expect.closeTo(2.6),
      },
      {
        storageClass: 'NEARLINE',
        bytes: 10 * GIB,
        monthlyCost: expect.closeTo(0.15),
      },
    ]);
    const [first, second] = request.mock.calls.map(([options]) => options);
    expect(first.url).toMatch('/projects/my-project/timeSeries');
    expect(first.params.filter).toMatch('bucket_name="files"');
    expect(second.params.pageToken).toBe('next');
  });

  it('needs the project', async () => {
    await expect(
      create().getUsage({ ...target, accountId: undefined }),
    ).rejects.toThrow('Google Cloud project');
    expect(request).not.toHaveBeenCalled();
  });
});

it.each([
  [{ vendor: 'azure', region: 'a', usdPerGiBMonth: {} }, 'vendor'],
  [
    { vendor: 'aws', region: 'a', usdPerGiBMonth: { STANDARD: -1 } },
    'STANDARD',
  ],
])('refuses the price %j', (price, text) => {
  expect(() => create({ prices: [price] })).toThrow(text);
});
