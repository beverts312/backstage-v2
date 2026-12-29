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
```

In another account than its own, it assumes `role`, with a session that can only use the
objects of the one bucket. [docs/storage-browser.md](../../docs/storage-browser.md) has
what rights are needed.
