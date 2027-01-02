# gcs-node

A node library for backend plugins that use Google Cloud Storage. It gives a
plugin a service, `gcsServiceRef`, for the buckets listed in the app config.
Nothing else can be reached: a bucket that is not listed is refused.

Credentials are Application Default Credentials, such as Workload Identity on
GKE, a service account on the host or `GOOGLE_APPLICATION_CREDENTIALS`. To use
an account for these buckets only, and not for everything in the backend that
uses Google Cloud, set its key in [`gcs.credentials`](#configuration).

The HTTP side, which serves objects to browsers, is in
[gcs-backend](../gcs-backend/README.md). To add the entities in a bucket's files
to the catalog, use
[catalog-backend-module-gcs](../catalog-backend-module-gcs/README.md).

## Using it

```ts
import { gcsServiceRef } from '@beverts312/backstage-plugin-gcs-node';

env.registerInit({
  deps: { gcs: gcsServiceRef },
  async init({ gcs }) {
    const bucket = gcs.bucket('my-bucket').withPrefix('my-plugin/');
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

To not lose someone else's change, give `put` the ETag that you read as `ifMatch`, or
`null` for a new object. `delete` takes `ifMatch` too. If it has changed, you get a `ConflictError`.

If the objects can have entities for the catalog, publish an event after a change, so that
[catalog-backend-module-gcs](../catalog-backend-module-gcs/README.md) reads them right away:

```ts
await events.publish({
  topic: GCS_OBJECTS_CHANGED_TOPIC,
  eventPayload: { bucket: bucket.name, objects: [`${bucket.prefix}a/b.yaml`] },
});
```

`list` gives one folder level, with the folders below it in `prefixes`. With
`recursive: true` it gives the objects at any depth instead, except those whose
name fails the checks above. Go on until there is no `nextPageToken`:

```ts
let pageToken: string | undefined;
do {
  const page = await bucket.list({ recursive: true, pageToken });
  // page.objects
  pageToken = page.nextPageToken;
} while (pageToken);
```

### Signed URLs

`signedReadUrl` gives a URL that reads one object straight from Cloud Storage, whole
or by range, so its bytes don't go through the backend:

```ts
const url = await bucket.signedReadUrl('a/clip.mp4', {
  expiresIn: 15 * 60, // seconds, at most 7 days
  contentType: 'video/mp4', // optional: instead of the object's own
  download: 'My clip.mp4', // optional: save it under this name, not show it
});
```

- **Anyone who has the URL can use it until it expires.** Check first that the user may
  read the object, keep `expiresIn` short, and don't log the URL.
- It doesn't notice that an object is missing, or that the account can't read it. The
  account needs `storage.objects.get`.
- With a service account key, in `gcs.credentials` or
  `GOOGLE_APPLICATION_CREDENTIALS`, it signs by itself. Without one, such as with
  Workload Identity, each URL takes a request to the IAM API. That API has to be on,
  and the account needs the role `roles/iam.serviceAccountTokenCreator` on itself.
  Your own `gcloud` login can't sign.

For tests, `createInMemoryGcsService({ config })` follows the same rules with
no network.

### Buckets that aren't in the config

`createGcsBucket` gives a bucket by its name, with credentials. Nothing limits
which one, so the plugin has to check that, and who asks.
[storage-node](../storage-node/README.md) uses it for the buckets in the catalog.

## Configuration

```yaml
gcs:
  projectId: my-project # optional, if it cannot be found from the key or environment
  credentials: # optional: a service account key, as JSON text or an object
    $file: ./local/gcs-reader.json
  buckets:
    - name: my-bucket
      prefix: sites/ # optional: confine everything to this folder
      http: none # none (default), authenticated or public
      maxBytes: 10485760 # optional: limit for writes
      allowedContentTypes: [image/*, text/html] # optional: limit for writes
      cacheControl: private, max-age=60 # optional: for HTTP reads
      indexDocument: index.html # optional: served for a folder URL
  frameAncestors: ["'self'"] # who may embed served objects
  sandboxActiveContent: true # serve HTML, SVG and other XML in a CSP sandbox
```

A bad config stops the backend from starting. The key is a secret: keep its file
out of Git.

### Permissions for a bucket

To make an account that can only read one bucket, and a key for it:

```sh
project=acme-project
bucket=acme-media
account=backstage-media

gcloud iam service-accounts create "$account" --project="$project"
gcloud storage buckets add-iam-policy-binding "gs://$bucket" \
  --member="serviceAccount:$account@$project.iam.gserviceaccount.com" \
  --role=roles/storage.objectViewer

# This is a secret: don't commit or share it.
gcloud iam service-accounts keys create media-gcs.json \
  --project="$project" --iam-account="$account@$project.iam.gserviceaccount.com"
```

If the second command says that the account doesn't exist, wait a minute and run it again. Put the
key where the backend can read it, and name it in `gcs.credentials`. To write too, use
`roles/storage.objectUser`. All buckets in `gcs.buckets` use the same account.
