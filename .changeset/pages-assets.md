---
'@beverts312/backstage-plugin-pages-backend': minor
---

Add asset uploads: `POST /pages/:pageId/assets` takes a multipart `file` from
editors of the page, and `GET /assets/:assetId` serves it to anyone who can
read the page, also with the Backstage user cookie so `<img>` tags work. Size
and type limits are set by `pages.assets.maxSize` and
`pages.assets.allowedTypes`. Bytes are kept in the database, behind a new
`AssetStorage` interface.
