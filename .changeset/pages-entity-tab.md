---
'@beverts312/backstage-plugin-pages': minor
'@beverts312/backstage-plugin-pages-backend': patch
---

Add a Pages tab to catalog entity pages (`entity-content:pages/pages`, at
`/pages`), listing the pages attached to the entity as a tree. The entity's
owners, and members of `pages.admins`, get a New page button that creates a
page attached to the entity. The tab shows for every kind of entity; set
`filter` in its config to show it for fewer.

`pages.admins` is now visible to the frontend, which uses it to offer admins
the New page button on entities they do not own.
