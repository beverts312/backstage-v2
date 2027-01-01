# @beverts312/backstage-plugin-maps-backend

Finds where the buildings and people in the Backstage catalog are, with Google's Geocoding API,
and keeps that for up to 28 days. It is for the page with all of them on one map, which the
[maps plugin](../maps/README.md#the-page) has. It also lists where media assets were recorded, for that page and
[the tab of collections](../maps/README.md#the-tab-of-collections), and has the frame with the map. The maps on the
pages of buildings, people and assets don't need it.

## Installation

```sh
# From your root directory
yarn --cwd packages/backend add @beverts312/backstage-plugin-maps-backend
```

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-maps-backend'));
```

## Configuration

```yaml
# app-config.yaml
maps:
  geocoding:
    # Without it, nothing is sent to Google, and nothing has a position.
    apiKey: ${MAPS_GEOCODING_API_KEY}
  # For the map itself. Without it, the page only has a list.
  javascript:
    apiKey: ${MAPS_JAVASCRIPT_API_KEY}
    mapId: ${MAPS_MAP_ID}
  people:
    # Whether to include people. Off by default.
    enabled: false
  media:
    # Whether to include media assets. Off by default.
    enabled: false
```

Make the keys as in the [maps README](../maps/README.md#keys). The one for geocoding must not be the
same as the others, which everyone who opens the app can read.

## What is sent to Google

The addresses of buildings and, if they are on, the locations of people. The names aren't sent,
and neither is who asked. Unlike with maps on entity pages, one request to the API sends **all**
that the user may see and that aren't in the cache.

Nothing about media assets is sent from here. With those on a map, the browser gives their coordinates to Google's
script.

## Who can see what

It reads the catalog as the signed-in user, so they only get what they may see there. Someone who
may not see people isn't told that there are any. **Without a permission policy that hides them,
everyone sees every person**; see the
[people module](../catalog-backend-module-contacts/README.md).

The same goes for media assets: one that only some people may view is only there for them.

It takes no addresses from the browser, so nobody can use your key to look up others. Services
can't use it, only users.

## API

`GET /api/maps/locations`

```json
{
  "items": [
    {
      "entityRef": "user:people/jane-example",
      "type": "person",
      "title": "Jane Example",
      "address": "Denver, CO",
      "position": {
        "latitude": 39.7392358,
        "longitude": -104.990251,
        "precision": "city"
      }
    }
  ]
}
```

`address` is the text in the catalog. There is no `position` if Google doesn't find it or can't be
asked. `lookupFailed` is `true` if it couldn't be looked up, such as without a key or if Google refuses it.
`maps-common` has a client.

| Precision | What Google found                                    |
| --------- | ---------------------------------------------------- |
| `address` | A street address, building or business               |
| `city`    | A city, or a part of one: a postcode, area or street |
| `region`  | A state, county or other region                      |
| `country` | A country, or something that isn't known here        |

What is between two of them has the wider one, so nothing seems more exact than it is.

`GET /api/maps/media`

```json
{
  "items": [
    {
      "entityRef": "mediaasset:default/beach",
      "title": "Beach at dawn",
      "latitude": 39.7392,
      "longitude": -104.9903
    }
  ]
}
```

These are the [media assets](../media/README.md) with a
[location](../media-common/README.md#location) that the user may see. It is empty unless
`maps.media.enabled` is on. `?relatedTo=mediacollection:default/summer-2026` leaves only those that are
related to an entity. They have coordinates already, so nothing is sent to Google or cached.

`GET /api/maps/frame` is the page that the app has in a frame, with Google's map. It works without
signing in, as a frame can't, and has nothing but the key for the JavaScript API. Only the app at
`app.baseUrl` may have it in a frame. See
[why the map is in a frame](../maps/README.md#why-the-map-is-in-a-frame).

## The cache

Google's [terms](https://cloud.google.com/maps-platform/terms/maps-service-terms) allow coordinates
to be kept for 30 days. The database has them, the precision above and a hash of the address, but
not the address itself or anything else that Google answers. The terms don't mention a precision that
is worked out from the answer, so check for yourself whether you are fine with keeping that.

Entries aren't used after 28 days, and a task deletes them within 6 hours. A changed address is
looked up again. One that failed, such as while Google can't be reached, is tried again the next time.

The log says how many addresses failed and why, but not which.

## Development

After a change to `src/schema/openapi.yaml`, run `yarn generate` here.
