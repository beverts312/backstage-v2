# @beverts312/backstage-plugin-pages

## 0.6.1

### Patch Changes

- [#105](https://github.com/beverts312/backstage-v2/pull/105) [`0da7554`](https://github.com/beverts312/backstage-v2/commit/0da7554b94248f5515ea38c682605a0960ee2748) Thanks [@beverts312](https://github.com/beverts312)! - Export `PagesFeed` and `PagesFeedProps`, so home pages that do not use `@backstage/plugin-home` can render the feed of labelled pages directly.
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

- [`e31cc4c`](https://github.com/beverts312/backstage-v2/commit/e31cc4cfb6398771a0d4fdade683706fe5cb015a) Thanks [@beverts312](https://github.com/beverts312)! - Show a page's owner, attachment and last-updated time inline with its title, status and actions.
- Updated dependencies []:
  - @beverts312/backstage-plugin-pages-common@0.5.1

## 0.5.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-pages-common@0.5.0

## 0.4.0

### Minor Changes

- [#96](https://github.com/beverts312/backstage-v2/pull/96) [`ad103be`](https://github.com/beverts312/backstage-v2/commit/ad103be91fd16fc52fa586762e2dc9413fc96aad) Thanks [@beverts312](https://github.com/beverts312)! - The page editor uploads images and files: paste or drop them into the page,
  or use the new Insert image and Attach file buttons. Images are inserted as
  images, other files as download links, each where it was pasted or dropped
  once the upload finishes. Uploads show their progress and can be cancelled;
  failed uploads show the backend's reason and can be retried.

  Before showing uploaded images, the read view and the editor have the pages
  backend set the Backstage user cookie, and keep it fresh, so that `<img>`
  tags can load them. `PagesApi` gains `uploadAsset` and `issueAssetCookie`,
  and `PagesClient` takes an optional `identityApi`, which lets uploads report
  progress. pages-common exports `INLINE_ASSET_MIME_TYPES`, the asset types
  shown as images.

- [#87](https://github.com/beverts312/backstage-v2/pull/87) [`1441427`](https://github.com/beverts312/backstage-v2/commit/1441427d18392537693474382b0cdb453549dfe6) Thanks [@beverts312](https://github.com/beverts312)! - Add the page editor at `/pages/:pageId/edit`: a Tiptap editor with a formatting toolbar that saves drafts automatically a moment after each change. When someone else saved the page in the meantime, a dialog asks whether to keep your changes or continue from theirs, instead of overwriting. Pages can now be created, renamed, moved and deleted from the UI. `createPagesExtensions` takes `editable` and `placeholder` options.

- [#97](https://github.com/beverts312/backstage-v2/pull/97) [`5d5483a`](https://github.com/beverts312/backstage-v2/commit/5d5483aa652e3a86e617e90b34e7f04503d1c7fe) Thanks [@beverts312](https://github.com/beverts312)! - Add a Pages tab to catalog entity pages (`entity-content:pages/pages`, at
  `/pages`), listing the pages attached to the entity as a tree. The entity's
  owners, and members of `pages.admins`, get a New page button that creates a
  page attached to the entity. The tab shows for every kind of entity; set
  `filter` in its config to show it for fewer.

  `pages.admins` is now visible to the frontend, which uses it to offer admins
  the New page button on entities they do not own.

- [#85](https://github.com/beverts312/backstage-v2/pull/85) [`c8185ac`](https://github.com/beverts312/backstage-v2/commit/c8185acf532c45f20086dd0ad51838219054f1b4) Thanks [@beverts312](https://github.com/beverts312)! - Add the pages API client (`pagesApiRef`, `PagesClient`), the page tree at `/pages` and a read-only view of each page at `/pages/:pageId`, rendered with Tiptap. `createPagesExtensions` and `PageContentView` are exported for the editor to share.

- [#88](https://github.com/beverts312/backstage-v2/pull/88) [`64ac301`](https://github.com/beverts312/backstage-v2/commit/64ac30175da0860e8d080304131ee125d81b6a63) Thanks [@beverts312](https://github.com/beverts312)! - Add publishing and version history. A page shows whether it is published, a draft, or has unpublished changes, and editors can publish or unpublish it. Its history at `/pages/:pageId/history` lists revisions with their author, time and message, and shows each revision rendered and its text changes from the revision before. A revision can be restored as a new draft or published directly.

- [#89](https://github.com/beverts312/backstage-v2/pull/89) [`f028346`](https://github.com/beverts312/backstage-v2/commit/f0283468424792c14a4a707b0c72651fc829c20d) Thanks [@beverts312](https://github.com/beverts312)! - Show each user only the page controls they may use, and add sharing. Edit, Publish, History, Move, Share, Unpublish, Delete and New page each appear only when the permission policy allows them, and the editor and history say so when the user may not edit the page. A Share dialog sets whether everyone may read a published page or only its owner and the users and groups it is shared with, and gives users and groups from the catalog a viewer, editor or manager role. Restricted pages are marked as such.

- [#98](https://github.com/beverts312/backstage-v2/pull/98) [`7b4c6c6`](https://github.com/beverts312/backstage-v2/commit/7b4c6c633a338624b007d7d32ac04dd0a6a550e4) Thanks [@beverts312](https://github.com/beverts312)! - Add search for pages. The new `search-backend-module-pages` indexes the
  published revision of every published page, and search only shows a user the
  pages they may read. The pages plugin adds a search result item and a "Pages"
  result type to the search page.

### Patch Changes

- [#99](https://github.com/beverts312/backstage-v2/pull/99) [`0663b1d`](https://github.com/beverts312/backstage-v2/commit/0663b1d6fb9bad0dfb684000a762b0ad136a7d2a) Thanks [@beverts312](https://github.com/beverts312)! - Document the pages plugin: READMEs for the frontend and backend packages, the
  `pages.*` options in `app-config.yaml`, example pages in the dev backend, a dev
  app with a user picker, and Playwright tests for creating, editing,
  publishing, sharing and searching a page as two users.
- Updated dependencies [[`ad103be`](https://github.com/beverts312/backstage-v2/commit/ad103be91fd16fc52fa586762e2dc9413fc96aad)]:
  - @beverts312/backstage-plugin-pages-common@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-pages-common@0.3.0

## 0.2.0

### Minor Changes

- [#43](https://github.com/beverts312/backstage-v2/pull/43) [`f4b798c`](https://github.com/beverts312/backstage-v2/commit/f4b798c48cb5a490c01a552ebfc3150ee908ae15) Thanks [@beverts312](https://github.com/beverts312)! - First public release on npm under the `@beverts312` scope (previously the private `@internal/` scope), licensed Apache-2.0.

### Patch Changes

- Updated dependencies [[`f4b798c`](https://github.com/beverts312/backstage-v2/commit/f4b798c48cb5a490c01a552ebfc3150ee908ae15)]:
  - @beverts312/backstage-plugin-pages-common@0.2.0
