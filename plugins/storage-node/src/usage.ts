import {
  BucketUsage,
  estimateMonthlyCost,
  getListPrices,
  StoragePrices,
  StorageVendor,
} from '@beverts312/backstage-plugin-storage-common';

/** A size that a provider reported for a part of a bucket. */
export interface ReportedSize {
  storageClass: string;
  bytes: number;
  time: Date;
}

/** Prices from the config, by `<vendor>/<region>`. They go before the list prices. */
export type PriceOverrides = Record<string, StoragePrices>;

/** Older than the newest by more than this: the bucket has nothing there any more. */
const SAME_REPORT_MS = 60 * 60 * 1000;

/** Adds up the sizes of the latest report by storage class, with their cost. */
export function toUsage(options: {
  vendor: StorageVendor;
  region: string;
  sizes: ReportedSize[];
  overrides: PriceOverrides;
}): BucketUsage {
  const { vendor, region, sizes, overrides } = options;
  if (sizes.length === 0) {
    return { bytes: 0, classes: [] };
  }
  const latest = Math.max(...sizes.map(({ time }) => time.getTime()));
  const byClass = new Map<string, number>();
  for (const { storageClass, bytes, time } of sizes) {
    if (bytes > 0 && latest - time.getTime() <= SAME_REPORT_MS) {
      byClass.set(storageClass, (byClass.get(storageClass) ?? 0) + bytes);
    }
  }
  const prices: StoragePrices = {
    ...getListPrices(vendor, region),
    ...overrides[`${vendor}/${region}`],
  };
  const classes = [...byClass]
    .sort(([, a], [, b]) => b - a)
    .map(([storageClass, bytes]) => {
      const tiers = prices[storageClass];
      return {
        storageClass,
        bytes,
        ...(tiers ? { monthlyCost: estimateMonthlyCost(bytes, tiers) } : {}),
      };
    });
  const isPriced = classes.every(c => c.monthlyCost !== undefined);
  return {
    reportedAt: new Date(latest).toISOString(),
    bytes: classes.reduce((sum, c) => sum + c.bytes, 0),
    classes,
    ...(isPriced
      ? { monthlyCost: classes.reduce((sum, c) => sum + c.monthlyCost!, 0) }
      : {}),
  };
}
