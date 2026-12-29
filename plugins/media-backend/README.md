# @beverts312/backstage-plugin-media-backend

A backend plugin that serves the files of [media assets](../media-common/README.md) to
browsers, and changes the YAML of assets. Someone can load a file if they may see the
asset in the catalog.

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

### Editing assets

Editors can change an asset on its page if its YAML is

- in a store, from a scan with
  [`writeTo`](../catalog-backend-module-media/README.md#writing-yaml) `sidecar` or `store`,
- in the repo and folder of a scan with `writeTo` `git`, or
- in `media.catalogRepo`:

```yaml
media:
  catalogRepo:
    url: https://github.com/acme/catalog
    branch: main # the default
    path: media # the default: the folder with the assets, at any depth
```

For other assets, the page says where the YAML is.

- **Changes to a repo are commits to `branch`**, without a pull request. They need
  `integrations.github` with `contents: write`, and a branch that takes commits from it.
  The message names the asset and who changed it, but not what they changed.
- Only the fields that are different are written. Comments and other fields stay.
- A scan that adds files at the same time is no conflict. A change to the same asset by
  someone else is, and gives 409.
- Changes to YAML in a store show at once if the catalog runs in the same backend, or with
  the [events backend](https://backstage.io/docs/plugins/events/). Otherwise, they show
  after the next scan.
- The owner or one of the admins has to be a user, or a group with members, in the catalog,
  so that a typo can't leave an asset that nobody can manage. This doesn't check that they
  can sign in. `media.admins` can always change it.
- Each try is in the [audit log](https://backstage.io/docs/backend-system/core-services/auditor)
  as `asset-update`, with who, which asset and which fields, but not what is in them.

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

### Changing an asset

`GET /api/media/details/<namespace>/<name>` gives what the asset's YAML says, for those
with `media.asset.update` for it. If Backstage can't write there, `isEditable` is false,
and `source` says where it is.

`PUT` changes it. `version` is the one from `GET`. `details` and `sharing` can each be left
out, but have to be complete otherwise. `sharing` also takes `media.asset.access.update`.

```json
{
  "version": "…",
  "change": {
    "details": { "title": "Beach at dawn", "tags": ["drone"] },
    "sharing": {
      "owner": "group:default/studio",
      "access": { "editors": ["user:default/jane"] }
    }
  }
}
```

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
- When it serves files, neither the log nor an error has a path, bucket or signed URL in
  it. A redirect does, and so does the name of a download. Editors do see where the YAML is.
