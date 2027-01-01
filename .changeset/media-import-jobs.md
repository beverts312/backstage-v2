---
'@beverts312/backstage-plugin-media': minor
'@beverts312/backstage-plugin-media-backend': minor
'@beverts312/backstage-plugin-media-common': minor
---

Imports of many files run in the backend now, so Backstage stays usable: the dialog can be closed, and the import goes on after a reload or a restart. The new tab `/media/imports` shows how they go, and can stop them. `MediaImportDialogProps.onDone` is called when the import starts, and again at its end if the dialog is still open. `MediaApi` has new methods for imports. Update the frontend and the backend together.
