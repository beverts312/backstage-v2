import { Config } from '@backstage/config';
import {
  estimateMonthlyCost,
  getListPrices,
  StorageVendor,
} from '@beverts312/backstage-plugin-storage-common';
import { readStorageConfig } from './config';
import { STANDARD_CLASSES } from './googleUsage';

/**
 * About what it costs to store this much for a month, in USD. Undefined if the price isn't
 * known.
 *
 * @public
 */
export type StorageCostEstimator = (stored: {
  vendor: StorageVendor;
  bytes: number;
  /** Defaults to `storage.aws.region` on AWS. */
  region?: string;
  /** Defaults to `STANDARD`. */
  storageClass?: string;
}) => number | undefined;

/**
 * Makes an estimator with the prices in `storage.prices`, and the list prices.
 *
 * @public
 */
export function createStorageCostEstimator(options: {
  config: Config;
}): StorageCostEstimator {
  const { aws, prices } = readStorageConfig(options.config);
  return ({ vendor, bytes, storageClass = 'STANDARD', ...rest }) => {
    const region = (
      rest.region ?? (vendor === 'aws' ? aws.region : '')
    ).toLowerCase();
    const name = storageClass.toUpperCase();
    const id =
      vendor === 'google' && STANDARD_CLASSES.includes(name)
        ? 'STANDARD'
        : name;
    const tiers = {
      ...getListPrices(vendor, region),
      ...prices[`${vendor}/${region}`],
    }[id];
    return tiers && estimateMonthlyCost(bytes, tiers);
  };
}
