---
'@beverts312/backstage-plugin-media': minor
'@beverts312/backstage-plugin-media-backend': minor
'@beverts312/backstage-plugin-media-common': minor
---

The workflow **Extract metadata** can add the SHA-256 of the original, and its exposure, color,
timecode, audio tags and credits. The page of an asset shows them, with a button to copy the checksum
and links to other assets with the same file. The search at `/media` finds assets by checksum, artist,
album, creator and keywords.

Update Backstage before the media worker, as older versions refuse the new fields.
