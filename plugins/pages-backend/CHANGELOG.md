# @beverts312/backstage-plugin-pages-backend

## 0.6.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-pages-common@0.6.1

## 0.6.0

### Minor Changes

- [`4c0a814`](https://github.com/beverts312/backstage-v2/commit/4c0a814b85546e3acf35939092cb95472b32cff5) Thanks [@beverts312](https://github.com/beverts312)! - Add page labels and a home page feed. Labels are standard (anyone who can
  edit a page sets them) or protected (declared in `pages.labels`, and only
  their owner, a user or group, can add or remove them). Pages list can filter by
  `labels` with `match=any|all` and sort by `published`, and pages now report
  `labels` and `publishedAt`. The pages plugin adds a `PagesFeed` home page
  widget with the newest published pages that carry the configured labels, and a
  **Labels** action on pages. Existing pages start with no labels. Adds a
  migration for the `page_labels` table and `pages.published_at`.

### Patch Changes

- Updated dependencies [[`4c0a814`](https://github.com/beverts312/backstage-v2/commit/4c0a814b85546e3acf35939092cb95472b32cff5)]:
  - @beverts312/backstage-plugin-pages-common@0.6.0

## 0.5.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-pages-common@0.5.1

## 0.5.0

### Minor Changes

- [#100](https://github.com/beverts312/backstage-v2/pull/100) [`c866e56`](https://github.com/beverts312/backstage-v2/commit/c866e56fa586266a2b19fbfbc328ef9da3cb2896) Thanks [@beverts312](https://github.com/beverts312)! - Add Google Cloud Storage as a place to keep uploaded assets. Set
  `pages.assets.storage.type` to `gcs` and `pages.assets.storage.gcs.bucket`;
  the backend reaches the bucket with Application Default Credentials. Uploads
  stay in the database by default, and existing uploads are not moved when the
  setting changes.

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-pages-common@0.5.0

## 0.4.0

### Minor Changes

- [#95](https://github.com/beverts312/backstage-v2/pull/95) [`39b5a6c`](https://github.com/beverts312/backstage-v2/commit/39b5a6cb5a8561ecee95309d60fc05c9e5b6264b) Thanks [@beverts312](https://github.com/beverts312)! - Add asset uploads: `POST /pages/:pageId/assets` takes a multipart `file` from
  editors of the page, and `GET /assets/:assetId` serves it to anyone who can
  read the page, also with the Backstage user cookie so `<img>` tags work. Size
  and type limits are set by `pages.assets.maxSize` and
  `pages.assets.allowedTypes`. Bytes are kept in the database, behind a new
  `AssetStorage` interface.

### Patch Changes

- [#99](https://github.com/beverts312/backstage-v2/pull/99) [`0663b1d`](https://github.com/beverts312/backstage-v2/commit/0663b1d6fb9bad0dfb684000a762b0ad136a7d2a) Thanks [@beverts312](https://github.com/beverts312)! - Document the pages plugin: READMEs for the frontend and backend packages, the
  `pages.*` options in `app-config.yaml`, example pages in the dev backend, a dev
  app with a user picker, and Playwright tests for creating, editing,
  publishing, sharing and searching a page as two users.

- [#97](https://github.com/beverts312/backstage-v2/pull/97) [`5d5483a`](https://github.com/beverts312/backstage-v2/commit/5d5483aa652e3a86e617e90b34e7f04503d1c7fe) Thanks [@beverts312](https://github.com/beverts312)! - Add a Pages tab to catalog entity pages (`entity-content:pages/pages`, at
  `/pages`), listing the pages attached to the entity as a tree. The entity's
  owners, and members of `pages.admins`, get a New page button that creates a
  page attached to the entity. The tab shows for every kind of entity; set
  `filter` in its config to show it for fewer.

  `pages.admins` is now visible to the frontend, which uses it to offer admins
  the New page button on entities they do not own.

- Updated dependencies [[`ad103be`](https://github.com/beverts312/backstage-v2/commit/ad103be91fd16fc52fa586762e2dc9413fc96aad)]:
  - @beverts312/backstage-plugin-pages-common@0.4.0

## 0.3.0

### Minor Changes

- [#78](https://github.com/beverts312/backstage-v2/pull/78) [`1b7051a`](https://github.com/beverts312/backstage-v2/commit/1b7051a7d255f37300960e488418e57515a45c98) Thanks [@beverts312](https://github.com/beverts312)! - Make the pages API permission-aware. The backend registers the `pages-page` permission rules `IS_OWNER`, `IS_ENTITY_OWNER`, `HAS_GRANT`, `IS_PUBLISHED` and `IS_PUBLIC`, and exports `pageConditions` and `createPageConditionalDecision` for permission policies. Listing pages applies conditional decisions as SQL filters, so pagination is exact. Attaching a page to a catalog entity requires owning the entity or being in `pages.admins`; the backend keeps a copy of entity owners, refreshed on the `pages.entityOwners.schedule` schedule (every 30 minutes by default). New `GET` and `PUT /pages/:pageId/grants` endpoints, guarded by `pages.page.manageAccess` and audited, read and replace a page's grants.

- [#78](https://github.com/beverts312/backstage-v2/pull/78) [`1b7051a`](https://github.com/beverts312/backstage-v2/commit/1b7051a7d255f37300960e488418e57515a45c98) Thanks [@beverts312](https://github.com/beverts312)! - Add the pages REST API under `/api/pages`, described by an OpenAPI spec: list, create, read, update and delete pages; save content as draft revisions (with a 409 when `baseRevisionId` is stale); publish and unpublish; and list, read and restore revisions. Editors see a page's latest draft, other readers its published revision, and pages that were never published are hidden from readers. Writes are recorded with the auditor.

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-pages-common@0.3.0

## 0.2.0

### Minor Changes

- [#43](https://github.com/beverts312/backstage-v2/pull/43) [`f4b798c`](https://github.com/beverts312/backstage-v2/commit/f4b798c48cb5a490c01a552ebfc3150ee908ae15) Thanks [@beverts312](https://github.com/beverts312)! - First public release on npm under the `@beverts312` scope (previously the private `@internal/` scope), licensed Apache-2.0.

### Patch Changes

- Updated dependencies [[`f4b798c`](https://github.com/beverts312/backstage-v2/commit/f4b798c48cb5a490c01a552ebfc3150ee908ae15)]:
  - @beverts312/backstage-plugin-pages-common@0.2.0
