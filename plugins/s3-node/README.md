# s3-node

A node library for backend plugins that use Amazon S3. It gives a plugin a
service, `s3ServiceRef`, for the buckets listed in the app config. Nothing
else can be reached: a bucket that is not listed is refused.

Credentials come from the AWS SDK's default chain, such as IAM roles for
service accounts on EKS, an instance role, `AWS_PROFILE` or
`AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. S3-compatible stores such as
MinIO or Cloudflare R2 work through `s3.endpoint`.

The HTTP side, which serves objects to browsers, is in
[s3-backend](../s3-backend/README.md).

## Using it

```ts
import { s3ServiceRef } from '@beverts312/backstage-plugin-s3-node';

env.registerInit({
  deps: { s3: s3ServiceRef },
  async init({ s3 }) {
    const bucket = s3.bucket('my-bucket').withPrefix('my-plugin/');
    await bucket.put('a/b.txt', Buffer.from('hello'), {
      contentType: 'text/plain',
    });
    const stream = await bucket.read('a/b.txt', {
      range: { start: 0, end: 99 },
    });
  },
});
```

Every key is checked. It cannot be empty or have `.`, `..` or empty segments, a
control character or a backslash, so a plugin cannot leave its prefix. A
missing object is a `NotFoundError`, a content type the bucket does not allow
is an `InputError` and a write over `maxBytes` is an `ObjectTooLargeError`.

A stream is uploaded in parts, so its length need not be known. `list` gives
each object's key, size, ETag and time; S3 lists no content type or metadata,
so call `head` for those. S3 stores metadata names in lower case.

For tests, `createInMemoryS3Service({ config })` follows the same rules with
no network.

## Configuration

```yaml
s3:
  region: us-east-1 # optional, if it cannot be found from the environment
  endpoint: https://minio.example.com # optional: an S3-compatible store
  forcePathStyle: false # optional: true for most S3-compatible stores
  buckets:
    - name: my-bucket
      region: eu-west-1 # optional: if it differs from s3.region
      prefix: sites/ # optional: confine everything to this folder
      http: none # none (default), authenticated or public
      maxBytes: 10485760 # optional: limit for writes
      allowedContentTypes: [image/*, text/html] # optional: limit for writes
      cacheControl: private, max-age=60 # optional: for HTTP reads
      indexDocument: index.html # optional: served for a folder URL
  frameAncestors: ["'self'"] # who may embed served objects
  sandboxActiveContent: true # serve HTML and SVG in a CSP sandbox
```

A bad config stops the backend from starting.
