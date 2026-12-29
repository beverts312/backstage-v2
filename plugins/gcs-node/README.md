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

For tests, `createInMemoryGcsService({ config })` follows the same rules with
no network.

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
  sandboxActiveContent: true # serve HTML and SVG in a CSP sandbox
```

A bad config stops the backend from starting. The key is a secret: keep its file
out of Git.
