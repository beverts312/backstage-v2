---
'@beverts312/backstage-plugin-media-common': minor
'@beverts312/backstage-plugin-media': minor
---

A media asset can have `spec.location`, with the `latitude` and `longitude` that someone set by hand. It goes before the location from the file, and stays when **Extract metadata** runs again. The card **Metadata** shows the one that applies, and `getMediaAssetLocation` gives it. Update the catalog and media backend plugins together with this, as older ones take the field for an error.
