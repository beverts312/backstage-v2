# @beverts312/backstage-plugin-pages-backend

## 0.4.0

### Patch Changes

- Updated dependencies []:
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
