---
'@beverts312/backstage-plugin-pages': minor
'@beverts312/backstage-plugin-pages-backend': minor
'@beverts312/backstage-plugin-pages-common': minor
---

Add page labels and a home page feed. Labels are standard (anyone who can
edit a page sets them) or protected (declared in `pages.labels`, and only
their owner, a user or group, can add or remove them). Pages list can filter by
`labels` with `match=any|all` and sort by `published`, and pages now report
`labels` and `publishedAt`. The pages plugin adds a `PagesFeed` home page
widget with the newest published pages that carry the configured labels, and a
**Labels** action on pages. Existing pages start with no labels. Adds a
migration for the `page_labels` table and `pages.published_at`.
