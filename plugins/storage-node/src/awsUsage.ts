import {
  CloudWatchClient,
  GetMetricDataCommand,
} from '@aws-sdk/client-cloudwatch';
import { ReportedSize } from './usage';

const DAY_SECONDS = 24 * 60 * 60;
/** Reports are daily, and can be late. */
const DAYS = 4;

/**
 * The storage types of CloudWatch, and the storage class that each is billed as. What
 * S3 adds to objects in Glacier is partly billed as Standard.
 */
const STORAGE_TYPES: Record<string, string> = {
  StandardStorage: 'STANDARD',
  GlacierS3ObjectOverhead: 'STANDARD',
  DeepArchiveS3ObjectOverhead: 'STANDARD',
  StandardIAStorage: 'STANDARD_IA',
  StandardIASizeOverhead: 'STANDARD_IA',
  StandardIAObjectOverhead: 'STANDARD_IA',
  OneZoneIAStorage: 'ONEZONE_IA',
  OneZoneIASizeOverhead: 'ONEZONE_IA',
  ReducedRedundancyStorage: 'REDUCED_REDUNDANCY',
  GlacierInstantRetrievalStorage: 'GLACIER_IR',
  GlacierIRSizeOverhead: 'GLACIER_IR',
  GlacierStorage: 'GLACIER',
  GlacierObjectOverhead: 'GLACIER',
  GlacierStagingStorage: 'GLACIER_STAGING',
  DeepArchiveStorage: 'DEEP_ARCHIVE',
  DeepArchiveObjectOverhead: 'DEEP_ARCHIVE',
  DeepArchiveStagingStorage: 'GLACIER_STAGING',
  IntelligentTieringFAStorage: 'INTELLIGENT_TIERING_FREQUENT',
  IntelligentTieringIAStorage: 'INTELLIGENT_TIERING_INFREQUENT',
  IntelligentTieringAIAStorage: 'INTELLIGENT_TIERING_ARCHIVE_INSTANT',
  IntelligentTieringAAStorage: 'INTELLIGENT_TIERING_ARCHIVE',
  IntelligentTieringDAAStorage: 'INTELLIGENT_TIERING_DEEP_ARCHIVE',
};

/** Gets the latest sizes of a bucket from CloudWatch, in the bucket's region. */
export async function getAwsSizes(
  client: CloudWatchClient,
  bucket: string,
): Promise<ReportedSize[]> {
  const types = Object.keys(STORAGE_TYPES);
  // From midnight, so that each period is a day in UTC, like the reports.
  const end = new Date();
  const start = new Date(end);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - DAYS);

  const sizes = new Map<string, ReportedSize>();
  let NextToken: string | undefined;
  do {
    const page = await client.send(
      new GetMetricDataCommand({
        StartTime: start,
        EndTime: end,
        ScanBy: 'TimestampDescending',
        NextToken,
        MetricDataQueries: types.map((type, i) => ({
          Id: `m${i}`,
          MetricStat: {
            Metric: {
              Namespace: 'AWS/S3',
              MetricName: 'BucketSizeBytes',
              Dimensions: [
                { Name: 'BucketName', Value: bucket },
                { Name: 'StorageType', Value: type },
              ],
            },
            Period: DAY_SECONDS,
            Stat: 'Average',
          },
        })),
      }),
    );
    for (const { Id, Timestamps, Values } of page.MetricDataResults ?? []) {
      const type = types[Number(Id?.slice(1))];
      // A result can go on in the next page, with older values.
      if (!sizes.has(type) && Timestamps?.[0] && Values?.[0] !== undefined) {
        sizes.set(type, {
          storageClass: STORAGE_TYPES[type],
          bytes: Values[0],
          time: Timestamps[0],
        });
      }
    }
    NextToken = page.NextToken;
  } while (NextToken);
  return [...sizes.values()];
}
