# pages-backend

The backend of the pages plugin: stores pages and their revisions, serves the
REST API at `/api/pages`, checks the Backstage permission framework on every
request and audits changes.

- Pages form a tree (`parentId`), may be attached to a catalog entity
  (`entityRef`), and are `public` or `restricted`.
- Content is Tiptap/ProseMirror JSON, validated against the schema in
  `@beverts312/backstage-plugin-pages-common`.
- Every save is a revision. A page is a draft until a revision is published;
  readers get the published revision, editors the latest.
- Access is decided by the permission policy: the page's owner, owners of its
  catalog entity, per-page grants (`viewer` < `editor` < `admin`) and
  visibility. The backend registers the rules the policy uses, so list
  requests are filtered in SQL. The repository's policy is in
  `plugins/permission-backend-module-app-policy`.
- Backend services may read pages but not change them, so the search collator
  can index published pages.
- Data is kept in the plugin's database (`knex` migrations in `migrations/`).

## Installation

This plugin is installed via the `@beverts312/backstage-plugin-pages-backend` package. To install it to your backend package, run the following command:

```bash
# From your root directory
yarn --cwd packages/backend add @beverts312/backstage-plugin-pages-backend
```

Then add the plugin to your backend in `packages/backend/src/index.ts`:

```ts
const backend = createBackend();
// ...
backend.add(import('@beverts312/backstage-plugin-pages-backend'));
```

## Configuration

```yaml
pages:
  # Groups whose members may do anything with any page.
  admins: []
  assets:
    # The largest upload, in bytes. Defaults to 10 MiB.
    maxSize: 10485760
    # The MIME types that may be uploaded; `image/*` allows every image type.
    # Defaults to PNG, JPEG, GIF, WebP and AVIF images, PDF, plain text, CSV,
    # Markdown, JSON, ZIP and Office documents.
    allowedTypes: [image/png, image/jpeg, application/pdf]
```

### Assets

Editors of a page upload files with `POST /api/pages/pages/:pageId/assets`
(multipart, one `file` field). `GET /api/pages/assets/:assetId` serves a file
to anyone who can read its page; it also accepts the Backstage user cookie, so
`<img>` tags can load images. Only PNG, JPEG, GIF, WebP and AVIF are served for
display; other types are served as downloads, and every asset is sent with
`X-Content-Type-Options: nosniff` and a sandboxing Content-Security-Policy.

By default the bytes are kept in the plugin database. To keep them in a Google
Cloud Storage bucket instead:

```yaml
pages:
  assets:
    storage:
      type: gcs
      gcs:
        bucket: my-company-backstage-pages
        # Optional. Objects are named `<prefix><asset id>`; defaults to
        # `pages/assets/`, and `/` uses the bucket root.
        prefix: pages/assets/
        # Optional, if the project cannot be found from the environment.
        projectId: my-company-project
```

The backend reaches the bucket with [Application Default
Credentials](https://cloud.google.com/docs/authentication/application-default-credentials),
such as Workload Identity on GKE, a service account on the host or
`GOOGLE_APPLICATION_CREDENTIALS`. That identity needs
`storage.objects.create` and `storage.objects.get` on the bucket, which
`roles/storage.objectUser` includes. The bucket can stay private: files are only
served through `GET /api/pages/assets/:assetId`, which checks access to the
page.

Switching storage does not move existing uploads: an asset stored in the
database is no longer found once `gcs` is set, and the other way round. Copy
the bytes over first (each asset's object is named after its ID) or start
with the setting you will keep. The `AssetStorage` interface is exported for
other stores, but there is no way to plug one in yet.

## API

All paths are under `/api/pages`.

| Method and path                                 | Purpose                                                                      |
| ----------------------------------------------- | ---------------------------------------------------------------------------- |
| `GET /pages`                                    | List pages: `parentId` (or `root`), `entityRef`, `status`, `limit`, `cursor` |
| `POST /pages`                                   | Create a page                                                                |
| `GET /pages/:pageId`                            | A page with the revision the caller should see                               |
| `PATCH /pages/:pageId`                          | Change title, slug, parent, owner or visibility                              |
| `DELETE /pages/:pageId`                         | Delete a page (a soft delete)                                                |
| `PUT /pages/:pageId/content`                    | Save a new draft revision (needs `baseRevisionId`)                           |
| `POST /pages/:pageId/publish`, `/unpublish`     | Publish a revision (default: the latest), or unpublish                       |
| `GET /pages/:pageId/revisions[/:revisionId]`    | Revision history                                                             |
| `POST /pages/:pageId/revisions/:id/restore`     | Save an old revision as the new draft                                        |
| `GET`, `PUT /pages/:pageId/grants`              | Who the page is shared with                                                  |
| `POST /pages/:pageId/assets`, `GET /assets/:id` | Uploads, see Assets                                                          |

The request and response types are in the common package.

### Entity owners

A page attached to a catalog entity can be changed by the entity's owners. To
keep list requests fast, the owners of those entities are copied from the
catalog and refreshed every 30 minutes by default:

```yaml
pages:
  entityOwners:
    schedule:
      frequency: { minutes: 30 }
      timeout: { minutes: 10 }
      initialDelay: { minutes: 1 }
```

## Development

Run `yarn start` in this package for a limited backend with mock auth and an
empty catalog, which is convenient when working on the backend itself. For
the whole plugin with example pages, users and search, run `yarn start` in
`packages/dev-backend`; see its README.
