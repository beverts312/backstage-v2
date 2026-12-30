---
'@beverts312/backstage-plugin-ring': minor
'@beverts312/backstage-plugin-ring-backend': minor
'@beverts312/backstage-plugin-ring-common': minor
'@beverts312/backstage-plugin-media': minor
---

**Import as media assets** when exporting Ring recordings now does all of it in the backend, also if the page
is closed, and then starts the workflows `metadata` and `thumbnail`. The dialog of `useMediaImportDialog` has
`workflowIds`, which are ticked at first.
