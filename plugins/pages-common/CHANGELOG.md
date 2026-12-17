# @beverts312/backstage-plugin-pages-common

## 0.6.1

No changes in this release.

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

## 0.5.1

No changes in this release.

## 0.5.0

No changes in this release.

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

## 0.3.0

No changes in this release.

## 0.2.0

### Minor Changes

- [#43](https://github.com/beverts312/backstage-v2/pull/43) [`f4b798c`](https://github.com/beverts312/backstage-v2/commit/f4b798c48cb5a490c01a552ebfc3150ee908ae15) Thanks [@beverts312](https://github.com/beverts312)! - First public release on npm under the `@beverts312` scope (previously the private `@internal/` scope), licensed Apache-2.0.
