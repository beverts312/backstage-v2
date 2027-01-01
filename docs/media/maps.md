# Locations and maps

Many photos and videos know where they were taken. Backstage can show that on Google Maps: on the page of an
asset, for a whole collection, and for everything at `/map`.

## Where a location comes from

| From        | How                                                                                                                                                      |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The file    | The workflow [Extract metadata](workflows.md) reads it. That happens by itself for imported files, unless you turned it off                              |
| Set by hand | [Editors of the asset](permissions.md#who-can-do-what-with-an-asset) choose **Edit** on its page, and fill in **Location**, such as `39.7392, -104.9903` |

What is set by hand goes before what the file says, and stays when **Extract metadata** runs again. To go back to
the one from the file, empty the field.

To copy coordinates from Google Maps, right-click the place and choose the numbers at the top.

**Assets from before have no location until their metadata is extracted.** Tick them at `/media`, choose
**Run workflow** and then **Extract metadata**. If the location is still missing after that, the file has none:
many apps take it out when they send or edit a photo.

## Who sees it

- **Everyone who can view an asset sees where it was taken**, as text and, if maps are on, on a map.
- **A correction doesn't hide the location from the file.** That stays in the YAML of the asset, which its viewers
  can see, and in the original, which they can download. To really remove it, take it out of the file, then run
  **Extract metadata** again.
- Assets that someone may not view are on none of their maps, and aren't in the numbers.

For photos taken at home, set [who can view them](permissions.md#who-can-do-what-with-an-asset).

## Turn on the maps

This is off by default, as it **sends the coordinates of assets to Google** whenever someone opens a map. Google
doesn't get their titles, names or pictures.

Make the keys as in the [maps README](../../plugins/maps/README.md#keys), and add what you want to
`deploy/local/app-config.local.yaml`:

```yaml
maps:
  media:
    enabled: true
  # A map on the page of each asset. This is free.
  embed:
    apiKey: <the key for the Maps Embed API>
  # The map of collections, and at /map. Without it, these only have lists.
  javascript:
    apiKey: <the key for the Maps JavaScript API>
    mapId: <the map ID>
```

Assets need no key for geocoding. Each time that someone opens the map of a collection or `/map` counts
towards Google's [free requests](../../plugins/maps/README.md#costs), so set a quota first.

| Where                                            | What it shows                                                                                   |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| The page of an asset                             | The card **Map**                                                                                |
| The page of a [collection](index.md#collections) | The tab **Map**, with its assets on one map and in a list, and how many of them have a location |
| [`/map`](../../plugins/maps/README.md#the-page)  | All assets, if you choose **Media** under **Show**. It opens with places and people             |

Assets that are close together share a marker with their number. Choose it to zoom in, until it shows the assets
with their thumbnails.

## If something is missing

- **An asset isn't on a map:** look for **Location** in the card **Metadata** on its page. Without it, see
  [above](#where-a-location-comes-from).
- **The location shows, but no map:** `maps.media.enabled` or the key is missing.
- **The frame of the map is empty or refuses to connect:** the
  [content security policy](../../plugins/maps/README.md#content-security-policy) doesn't allow it, or the key
  isn't for the URL of your app.
- **"The map isn't set up":** `maps.javascript` is missing. The list works without it.
