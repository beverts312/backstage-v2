---
'@beverts312/backstage-plugin-pages-backend': minor
---

Make the pages API permission-aware. The backend registers the `pages-page` permission rules `IS_OWNER`, `IS_ENTITY_OWNER`, `HAS_GRANT`, `IS_PUBLISHED` and `IS_PUBLIC`, and exports `pageConditions` and `createPageConditionalDecision` for permission policies. Listing pages applies conditional decisions as SQL filters, so pagination is exact. Attaching a page to a catalog entity requires owning the entity or being in `pages.admins`; the backend keeps a copy of entity owners, refreshed on the `pages.entityOwners.schedule` schedule (every 30 minutes by default). New `GET` and `PUT /pages/:pageId/grants` endpoints, guarded by `pages.page.manageAccess` and audited, read and replace a page's grants.
