# s3-backend

A backend plugin that serves objects from Amazon S3 buckets over HTTP. Objects
are streamed through the backend, so Backstage checks who is asking on every
request and the buckets can stay private. Backend plugins that only need to
store and read objects use [s3-node](../s3-node/README.md) instead and do not
need this plugin.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-s3-backend'));
```

## Configuration

Buckets are set up in `s3.buckets`; see the
[s3-node README](../s3-node/README.md#configuration) for every setting. Only
a bucket whose `http` setting is not `none` is served:

```yaml
s3:
  region: us-east-1
  buckets:
    - name: team-sites
      prefix: sites/
      http: authenticated
      indexDocument: index.html
```

| `http`          | Who may read                                                      |
| --------------- | ----------------------------------------------------------------- |
| `none`          | No one over HTTP. Backend plugins can still use the bucket.       |
| `authenticated` | A signed-in user or a service. The user cookie works for `<img>`. |
| `public`        | Anyone, with no sign-in. Use it only for content anyone may read. |

Reading is all the plugin does over HTTP. Plugins that write objects use the
service, and do their own access checks.

Give the backend's IAM role `s3:GetObject` and `s3:ListBucket` on a bucket that
is only read, and also `s3:PutObject` and `s3:DeleteObject` if plugins write to
it. Without `s3:ListBucket`, S3 answers 403 instead of 404 for a missing object.

## API

`GET` or `HEAD /api/s3/buckets/<bucket>/objects/<key>`

- A folder URL, such as `/objects/` or `/objects/docs/`, gets the bucket's
  `indexDocument`, if it has one.
- `ETag` and `Last-Modified` are set and `If-None-Match` gets a 304. A single
  `Range` gets a 206, and an `If-Range` that does not match gets the whole object.
- `?download` adds `Content-Disposition: attachment`.
- A missing object, a bucket that is not served and a bucket that does not exist
  all give 404.

## Safety

- Every response has `X-Content-Type-Options: nosniff` and a `frame-ancestors`
  policy from `s3.frameAncestors`.
- HTML, SVG and other XML objects are served in a CSP sandbox without `allow-same-origin`,
  so uploaded markup cannot use the Backstage user's cookie or tokens. Set
  `s3.sandboxActiveContent: false` only for buckets you fully trust.
- A key that has `.`, `..` or empty segments is refused, and a bucket's
  `prefix` confines every read.
