import { InputError } from '@backstage/errors';
import { GcsCredentials } from '@beverts312/backstage-plugin-gcs-node';
import { GoogleAuth } from 'google-auth-library';
import { StorageBucketTarget } from './types';
import { ReportedSize } from './usage';

const MONITORING_API = 'https://monitoring.googleapis.com/v3';
const SCOPE = 'https://www.googleapis.com/auth/monitoring.read';
/** Sizes are measured daily and then repeated, with some delay. */
const WINDOW_MS = 48 * 60 * 60 * 1000;

/** Older names of Standard, with the same price in the same location. */
export const STANDARD_CLASSES = ['REGIONAL', 'MULTI_REGIONAL'];

interface TimeSeriesPage {
  timeSeries?: Array<{
    metric?: { labels?: { storage_class?: string; type?: string } };
    resource?: { labels?: { location?: string } };
    /** The newest first. */
    points?: Array<{
      interval: { endTime: string };
      value: { doubleValue?: number };
    }>;
  }>;
  nextPageToken?: string;
}

/** Gets the sizes of buckets from Cloud Monitoring. */
export class GoogleMetrics {
  private readonly auth: GoogleAuth;

  constructor(credentials?: GcsCredentials) {
    this.auth = new GoogleAuth({
      scopes: SCOPE,
      ...(credentials
        ? {
            credentials: {
              client_email: credentials.clientEmail,
              private_key: credentials.privateKey,
            },
          }
        : {}),
    });
  }

  /** The latest sizes of a bucket, and the location that it is in. */
  async getSizes(
    target: StorageBucketTarget,
  ): Promise<{ region: string; sizes: ReportedSize[] }> {
    const { accountId: project, bucket } = target;
    if (!project || !/^[a-z0-9.:-]+$/.test(project)) {
      throw new InputError(
        'The ID of the Google Cloud project of the bucket is needed',
      );
    }
    const end = new Date();
    const params = {
      filter: `metric.type="storage.googleapis.com/storage/v2/total_bytes" AND resource.labels.bucket_name="${bucket}"`,
      'interval.startTime': new Date(end.getTime() - WINDOW_MS).toISOString(),
      'interval.endTime': end.toISOString(),
      fields:
        'nextPageToken,timeSeries(metric.labels,resource.labels,points(interval.endTime,value))',
    };
    let region = target.region ?? '';
    // One for each class and type, such as live objects and old versions.
    const sizes = new Map<string, ReportedSize>();
    let pageToken: string | undefined;
    do {
      const { data } = await this.auth.request<TimeSeriesPage>({
        url: `${MONITORING_API}/projects/${encodeURIComponent(
          project,
        )}/timeSeries`,
        params: { ...params, ...(pageToken ? { pageToken } : {}) },
      });
      for (const { metric, resource, points } of data.timeSeries ?? []) {
        const { storage_class: name = 'STANDARD', type } = metric?.labels ?? {};
        const id = `${name}/${type}`;
        const point = points?.[0];
        // A series can go on in the next page, with older points.
        if (point && !sizes.has(id)) {
          const storageClass = name.toUpperCase();
          sizes.set(id, {
            storageClass: STANDARD_CLASSES.includes(storageClass)
              ? 'STANDARD'
              : storageClass,
            bytes: point.value.doubleValue ?? 0,
            time: new Date(point.interval.endTime),
          });
        }
        // The entity's own region can be missing or wrong.
        region = resource?.labels?.location?.toLowerCase() ?? region;
      }
      pageToken = data.nextPageToken || undefined;
    } while (pageToken);
    return { region, sizes: [...sizes.values()] };
  }
}
