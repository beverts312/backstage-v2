import { StorageVendor } from './location';

/** How much of a bucket is in one storage class. @public */
export interface StorageClassUsage {
  /** Such as `STANDARD` or `GLACIER_IR`. */
  storageClass: string;
  bytes: number;
  /** In USD. Not there if the price isn't known. */
  monthlyCost?: number;
}

/** How large a bucket is, and about what that costs. @public */
export interface BucketUsage {
  /**
   * When the provider reported the sizes, as an ISO time. Not there if it has reported
   * none, such as for an empty or a new bucket.
   */
  reportedAt?: string;
  /** In all classes, with old versions and unfinished uploads. */
  bytes: number;
  /** The largest first. */
  classes: StorageClassUsage[];
  /** In USD. Not there if the price of a class isn't known. */
  monthlyCost?: number;
}

/** The price of what is stored up to a size, in USD per GiB and month. @public */
export interface StoragePriceTier {
  /** In GiB. The last tier has none. */
  upTo?: number;
  price: number;
}

/** The prices of a region by storage class. @public */
export type StoragePrices = Record<string, StoragePriceTier[]>;

const GIB = 1024 ** 3;

const flat = (price: number): StoragePriceTier[] => [{ price }];
const S3_STANDARD: StoragePriceTier[] = [
  { upTo: 50 * 1024, price: 0.023 },
  { upTo: 500 * 1024, price: 0.022 },
  { price: 0.021 },
];

/** The same in each of the regions below. */
const S3_US: StoragePrices = {
  STANDARD: S3_STANDARD,
  STANDARD_IA: flat(0.0125),
  ONEZONE_IA: flat(0.01),
  REDUCED_REDUNDANCY: [
    { upTo: 1024, price: 0.024 },
    { upTo: 50 * 1024, price: 0.0236 },
    { upTo: 500 * 1024, price: 0.0232 },
    { upTo: 1000 * 1024, price: 0.0228 },
    { upTo: 5000 * 1024, price: 0.0224 },
    { price: 0.022 },
  ],
  GLACIER_IR: flat(0.004),
  GLACIER: flat(0.0036),
  DEEP_ARCHIVE: flat(0.00099),
  GLACIER_STAGING: flat(0.021),
  INTELLIGENT_TIERING_FREQUENT: S3_STANDARD,
  INTELLIGENT_TIERING_INFREQUENT: flat(0.0125),
  INTELLIGENT_TIERING_ARCHIVE_INSTANT: flat(0.004),
  INTELLIGENT_TIERING_ARCHIVE: flat(0.0036),
  INTELLIGENT_TIERING_DEEP_ARCHIVE: flat(0.00099),
};

/**
 * List prices, checked on 2026-12-29 against AWS's public price list and
 * https://cloud.google.com/storage/pricing. Google's are per hour there, and here for a
 * month of 730 hours.
 */
const LIST_PRICES: Record<StorageVendor, Record<string, StoragePrices>> = {
  aws: {
    'us-east-1': S3_US,
    'us-east-2': S3_US,
    'us-west-2': S3_US,
  },
  google: {
    'us-central1': {
      STANDARD: flat(0.02),
      NEARLINE: flat(0.01),
      COLDLINE: flat(0.004),
      ARCHIVE: flat(0.0012),
    },
    us: {
      STANDARD: flat(0.026),
      NEARLINE: flat(0.015),
      COLDLINE: flat(0.00875),
      ARCHIVE: flat(0.003),
    },
  },
};

/**
 * The list prices of a region by storage class. Empty if they aren't known.
 *
 * @public
 */
export function getListPrices(
  vendor: StorageVendor,
  region: string,
): StoragePrices {
  return LIST_PRICES[vendor][region] ?? {};
}

/**
 * What it costs to store this much for a month, in USD. Volume tiers are for a whole
 * account, but only this size is known, so it is a little high for large accounts.
 *
 * @public
 */
export function estimateMonthlyCost(
  bytes: number,
  tiers: StoragePriceTier[],
): number {
  const size = bytes / GIB;
  let from = 0;
  let cost = 0;
  for (const { upTo = Infinity, price } of tiers) {
    cost += Math.max(0, Math.min(size, upTo) - from) * price;
    from = upTo;
  }
  return cost;
}
