# @beverts312/backstage-plugin-media-backend

A backend plugin that serves the files of [media assets](../media-common/README.md) to
browsers. Someone can load a file if they may see the asset in the catalog.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-media-backend'));
```

It also needs [catalog-backend-module-media](../catalog-backend-module-media/README.md),
and a permission policy to
[keep restricted assets from people](../catalog-backend-module-media/README.md#permissions).
Without a policy, everyone who is signed in can load every file.

## Configuration

For [thumbnails and proxies](../catalog-backend-module-media/README.md#thumbnails-and-proxies),
`media.derive` says which Temporal `namespace` (`default`) and `taskQueue` (`media`) the
worker has. The stores are in `media.stores`; see
[media-node](../media-node/README.md#configuration).

```yaml
media:
  signedUrls:
    ttl: { minutes: 60 } # optional: how long a link to a file in a bucket works
```

### Content security policy

Browsers only play and show files from hosts that the app allows. If files are in a
bucket, add its host, such as `<bucket>.s3.<region>.amazonaws.com`,
`<bucket>.s3.<region>.wasabisys.com` or `storage.googleapis.com`:

```yaml
backend:
  csp:
    media-src: ["'self'", 'https://acme-media.s3.eu-central-1.wasabisys.com']
    img-src:
      ["'self'", 'data:', 'https://acme-media.s3.eu-central-1.wasabisys.com']
```

## API

`GET` or `HEAD /api/media/assets/<namespace>/<name>/files/<index>`

`index` is the place of the file in `spec.files`, from 0. `?download` saves the file
under its own name, instead of showing it.

| File                                                       | Answer to `GET`                                                       |
| ---------------------------------------------------------- | --------------------------------------------------------------------- |
| In a bucket                                                | A redirect to a signed URL. The bytes don't go through Backstage.     |
| In a folder                                                | Streamed, with `Range`, `If-Range`, `ETag` and `If-None-Match`.       |
| A thumbnail, captions or an SVG, also if it is in a bucket | Streamed, as they are small, need CORS, or could have a script in it. |

`HEAD` always gets the size and time of the file, so it tells whether a file is there.

| Status |                                                                                         |
| ------ | --------------------------------------------------------------------------------------- |
| 401    | Not signed in.                                                                          |
| 403    | Called by a plugin. A plugin uses [media-node](../media-node/README.md) instead.        |
| 404    | No such asset, **or the user may not see it**; the two look the same. Or no such file.  |
| 503    | The store can't be reached, or refuses. The log says which file and what kind of error. |

### Making files

`GET /api/media/derived/<namespace>/<name>` says what can be made for an asset, and `POST`
has it made. Both need a token, and are for those with `media.asset.update` for the asset.
For others, `GET` says that there is nothing to make, and `POST` gives 403.

```json
{ "missing": ["proxy"], "isArriving": true, "state": "idle" }
```

`state` is `idle`, `running`, `failed` with a `reason`, or `unavailable` if Temporal can't
be reached. `isArriving` is true if a file has been made that isn't in the catalog yet.

### From a browser

`<video>`, `<audio>` and `<img>` can't send a token, so they use the user cookie. Get it
first from `/api/media/.backstage/auth/v1/cookie`, such as with
`CookieAuthRefreshProvider` of `@backstage/plugin-auth-react`.

After the redirect, a browser asks the bucket itself for the rest of the file. **When the
signed URL expires, seeking fails**, with `error.code` 2 in Chromium. Load the file from
Backstage again then, and go back to the same time.

## Safety

- **Access is checked for each request to Backstage**, as the user. A signed URL is
  different: whoever has it can use it until it expires, also after they lose access to
  the asset.
- Only images, audio, video and captions are shown. Anything else is downloaded.
- SVG has a policy that blocks scripts, and so does everything that is downloaded.
- Neither the log nor an error has a path, bucket or signed URL in it. A redirect does,
  and so does the name of a download.
