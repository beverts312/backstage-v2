# gcs-backend

A backend plugin that serves objects from Google Cloud Storage buckets over
HTTP. Objects are streamed through the backend, so Backstage checks who is
asking on every request and the buckets can stay private. Backend plugins that
only need to store and read objects use [gcs-node](../gcs-node/README.md)
instead and do not need this plugin.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-gcs-backend'));
```

## Configuration

Buckets are set up in `gcs.buckets`; see the
[gcs-node README](../gcs-node/README.md#configuration) for every setting. Only
a bucket whose `http` setting is not `none` is served:

```yaml
gcs:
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

Grant the backend's service account `roles/storage.objectViewer` on a bucket
that is only read, or `roles/storage.objectUser` if plugins write to it.

## API

`GET` or `HEAD /api/gcs/buckets/<bucket>/objects/<key>`

- A folder URL, such as `/objects/` or `/objects/docs/`, gets the bucket's
  `indexDocument`, if it has one.
- `ETag` and `Last-Modified` are set and `If-None-Match` gets a 304. A single
  `Range` gets a 206, and an `If-Range` that does not match gets the whole object.
- `?download` adds `Content-Disposition: attachment`.
- A missing object, a bucket that is not served and a bucket that does not exist
  all give 404.

## Safety

- Every response has `X-Content-Type-Options: nosniff` and a `frame-ancestors`
  policy from `gcs.frameAncestors`.
- HTML, SVG and other XML objects are served in a CSP sandbox without `allow-same-origin`,
  so uploaded markup cannot use the Backstage user's cookie or tokens. Set
  `gcs.sandboxActiveContent: false` only for buckets you fully trust.
- A key that has `.`, `..` or empty segments is refused, and a bucket's
  `prefix` confines every read.
