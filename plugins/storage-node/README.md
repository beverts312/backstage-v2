# storage-node

A node library that connects to the S3 and Cloud Storage buckets of any account that the
backend's credentials can get into. For the few buckets that a plugin itself needs, use
[s3-node](../s3-node/README.md) or [gcs-node](../gcs-node/README.md) instead, which only
reach what is in the config.

```ts
import { storageServiceRef } from '@beverts312/backstage-plugin-storage-node';

const bucket = await storage.connect({
  vendor: 'aws',
  bucket: 'my-bucket',
  accountId: '123456789012',
});
const { objects, prefixes } = await bucket.list({ prefix: 'docs/' });
```

`storage.getUsage(target)` gives the size of a bucket by storage class, from CloudWatch or
Cloud Monitoring, and about what that costs a month.

`createStorageCostEstimator({ config })` makes a function that says about what it costs a month to
store some bytes, with the same prices.

`storage.openFilesystem(getFilesystemMounts(entity))` opens a file system that is mounted to
the backend, as a `MountedFolder`. It gives undefined for any that isn't in `storage.mounts`.
While nothing is mounted there, everything it does fails, and never looks empty.

**It doesn't check who asks.** Check that yourself first, as
[storage-backend](../storage-backend/README.md) does. For tests there is
`createInMemoryStorageService()`.

## Configuration

Everything is optional:

```yaml
storage:
  maxUploadBytes: 104857600 # the largest file that can be uploaded
  aws:
    region: us-east-1 # for buckets whose entity has none
    credentials: # default: the AWS SDK's own chain
      accessKeyId: ${STORAGE_AWS_ACCESS_KEY_ID}
      secretAccessKey: ${STORAGE_AWS_SECRET_ACCESS_KEY}
    role: OrganizationAccountAccessRole # assumed in other accounts
  google:
    projectId: my-project
    credentials: # default: Application Default Credentials
      $file: ./local/storage-browser.json
  mounts: # file systems that are mounted to the backend
    entity: component:default/backstage # what this Backstage is in the catalog
    paths:
      - path: /media # as in spec.mounts of the file system
        # folder: /elsewhere # where it really is, if not there
  prices: # for regions that have no built-in price, or another one
    - vendor: aws
      region: eu-west-1
      usdPerGiBMonth:
        STANDARD: 0.023
```

`mounts` is the list of folders that can be opened. An entity in the catalog can say which file
system is at one of these paths, but not add another.

In another account than its own, it assumes `role`, with a session that can only use the
objects of the one bucket, or read metrics. [docs/storage-browser.md](../../docs/storage-browser.md) has
what rights are needed.
