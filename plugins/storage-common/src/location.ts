import { Entity } from '@backstage/catalog-model';
import { getCloudResourceSpec } from '@beverts312/backstage-plugin-cloud-resources-common';

/** Who has the bucket: Amazon S3 or Google Cloud Storage. @public */
export type StorageVendor = 'aws' | 'google';

/** Which bucket an entity stands for. @public */
export interface BucketLocation {
  vendor: StorageVendor;
  /** The bucket's own name, not the entity's. */
  bucket: string;
  region?: string;
  /** The ref of the entity of the AWS account or Google project that it is in. */
  accountRef?: string;
}

/** The ID of a bucket for each vendor, with its name. */
const EXTERNAL_IDS: Record<StorageVendor, RegExp> = {
  aws: /^arn:aws[a-z-]*:s3:::([a-z0-9][a-z0-9.-]{1,61}[a-z0-9])$/,
  google: /^([a-z0-9][a-z0-9._-]{1,220}[a-z0-9])$/,
};
const REGION = /^[a-z0-9-]+$/;

const isStorageVendor = (vendor: string | undefined): vendor is StorageVendor =>
  vendor !== undefined && Object.keys(EXTERNAL_IDS).includes(vendor);

/**
 * Which bucket an entity stands for: a cloud resource of the type `bucket`, on AWS or
 * Google Cloud, with a valid `externalId`. Undefined for any other entity.
 *
 * @public
 */
export function getBucketLocation(entity: Entity): BucketLocation | undefined {
  const spec = getCloudResourceSpec(entity);
  if (entity.spec?.type !== 'bucket' || !spec?.success) {
    return undefined;
  }
  const { externalId, region, account } = spec.data;
  const vendor = spec.data.vendor?.toLowerCase();
  if (!isStorageVendor(vendor)) {
    return undefined;
  }
  const bucket = EXTERNAL_IDS[vendor].exec(externalId ?? '')?.[1];
  if (!bucket) {
    return undefined;
  }
  return {
    vendor,
    bucket,
    ...(region && REGION.test(region) ? { region } : {}),
    ...(account ? { accountRef: account } : {}),
  };
}
