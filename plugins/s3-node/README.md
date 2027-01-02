# s3-node

A node library for backend plugins that use Amazon S3. It gives a plugin a
service, `s3ServiceRef`, for the buckets listed in the app config. Nothing
else can be reached: a bucket that is not listed is refused.

Credentials come from the AWS SDK's default chain, such as IAM roles for
service accounts on EKS, an instance role, `AWS_PROFILE` or
`AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. A bucket can have its own key
instead. S3-compatible stores such as MinIO, Wasabi or Cloudflare R2 work through
an `endpoint`, for all buckets or for one. See
[Buckets in different stores](#buckets-in-different-stores).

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

A stream is uploaded in parts, so its length need not be known. S3 stores metadata
names in lower case.

To not lose someone else's change, give `put` the ETag that you read as `ifMatch`, or
`null` for a new object. If it has changed, you get a `ConflictError`. S3 checks this, and so does the library first, as not every service like S3 does.

`list` gives one folder level, with the folders below it in `prefixes`. With
`recursive: true` it gives the objects at any depth instead, except those whose
name fails the checks above. Go on until there is no `nextPageToken`. It gives each
object's key, size, ETag and time; S3 lists no content type or metadata, so call
`head` for those.

### Signed URLs

`signedReadUrl` gives a URL that reads one object straight from S3, whole or by
range, so its bytes don't go through the backend:

```ts
const url = await bucket.signedReadUrl('a/clip.mp4', {
  expiresIn: 15 * 60, // seconds, at most 7 days
  contentType: 'video/mp4', // optional: instead of the object's own
  download: 'My clip.mp4', // optional: save it under this name, not show it
});
```

- **Anyone who has the URL can use it until it expires.** Check first that the user may
  read the object, keep `expiresIn` short, and don't log the URL.
- With temporary credentials, such as those of a role, it stops working when they
  expire, also if that is before `expiresIn`.
- It makes no request, so it doesn't notice that an object is missing, or that the
  credentials can't read it. They need `s3:GetObject`.
- It is for `GET`. S3 refuses it for `HEAD`.

For tests, `createInMemoryS3Service({ config })` follows the same rules with
no network.

### Buckets that aren't in the config

`createS3Bucket` gives a bucket by its name, with an AWS account that has to own it. Nothing limits
which one, so the plugin has to check that, and who asks.
[storage-node](../storage-node/README.md) uses it for the buckets in the catalog.

## Configuration

```yaml
s3:
  region: us-east-1 # optional, if it cannot be found from the environment
  endpoint: https://minio.example.com # optional: an S3-compatible store
  forcePathStyle: false # optional: true for most S3-compatible stores
  buckets:
    - name: my-bucket
      region: eu-west-1 # optional: if it differs from s3.region
      endpoint: https://s3.example.com # optional: if it differs from s3.endpoint
      forcePathStyle: true # optional: if it differs from s3.forcePathStyle
      credentials: # optional: a key for this bucket only
        accessKeyId: ${MY_BUCKET_ACCESS_KEY_ID}
        secretAccessKey: ${MY_BUCKET_SECRET_ACCESS_KEY}
      prefix: sites/ # optional: confine everything to this folder
      http: none # none (default), authenticated or public
      maxBytes: 10485760 # optional: limit for writes
      allowedContentTypes: [image/*, text/html] # optional: limit for writes
      cacheControl: private, max-age=60 # optional: for HTTP reads
      indexDocument: index.html # optional: served for a folder URL
  frameAncestors: ["'self'"] # who may embed served objects
  sandboxActiveContent: true # serve HTML, SVG and other XML in a CSP sandbox
```

A bad config stops the backend from starting.

### Permissions for a bucket

Give the key only what it needs, with a policy like this one to read a bucket. It is the same for
Amazon S3 and Wasabi, also with `arn:aws`:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::acme-media"
    },
    {
      "Effect": "Allow",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::acme-media/*"
    }
  ]
}
```

1. Make a user that has only this policy, and an access key for it.
2. Put the key in the environment of the backend, and name the variables in `credentials` of the
   bucket, as [below](#buckets-in-different-stores).

To write too, add `s3:PutObject`, `s3:DeleteObject` and `s3:AbortMultipartUpload` on the objects.

### Buckets in different stores

This uses AWS and Wasabi at the same time:

```yaml
s3:
  region: us-east-1
  buckets:
    - name: acme-documents
    - name: acme-media
      region: eu-central-1
      endpoint: https://s3.eu-central-1.wasabisys.com
      credentials:
        accessKeyId: ${WASABI_ACCESS_KEY_ID}
        secretAccessKey: ${WASABI_SECRET_ACCESS_KEY}
```

Leave `s3.endpoint` out if any bucket is on AWS, as it applies to every bucket without
its own. Bucket names have to differ, also between stores.
