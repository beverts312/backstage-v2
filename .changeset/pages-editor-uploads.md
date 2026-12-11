---
'@beverts312/backstage-plugin-pages': minor
'@beverts312/backstage-plugin-pages-common': minor
---

The page editor uploads images and files: paste or drop them into the page,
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
