---
'@beverts312/backstage-plugin-media-common': minor
'@beverts312/backstage-plugin-media-backend': minor
'@beverts312/backstage-plugin-media': minor
---

Editors can set or correct the location of a media asset in the form to edit it, and go back to the one from the file. `PUT /api/media/details/<namespace>/<name>` takes `location`, and `null` to take out what was set by hand. Update the media backend together with the frontend, as an older backend refuses changes from the new form.
