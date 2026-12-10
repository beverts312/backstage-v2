---
'@beverts312/backstage-plugin-pages': minor
---

Add the page editor at `/pages/:pageId/edit`: a Tiptap editor with a formatting toolbar that saves drafts automatically a moment after each change. When someone else saved the page in the meantime, a dialog asks whether to keep your changes or continue from theirs, instead of overwriting. Pages can now be created, renamed, moved and deleted from the UI. `createPagesExtensions` takes `editable` and `placeholder` options.
