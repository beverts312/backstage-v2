# @beverts312/backstage-plugin-maps

Shows a map from Google on the pages of [buildings](../places/README.md) and
[people](../contacts/README.md), and where [media assets](../media/README.md) were recorded, in the
Backstage catalog.

- **Buildings** are shown by their `spec.address`. Rooms and yards have no map, as they are where
  their building is.
- **People** are shown by their `spec.details.location`, if you
  [turn that on](#what-is-sent-to-google). It can be a full address, a city, a state or a country.
  Users who can sign in have no map.
- **Media assets** are shown by their [location](../media-common/README.md#location), if you
  [turn that on](#what-is-sent-to-google). It is from the file, or was set by hand.

Without an address or location, there is no card.

The pages of media collections have a [tab](#the-tab-of-collections) with their assets on one map.

It also has a [page](#the-page) with all buildings and people on one map, or all media assets, which
is off by default.

## Installation

```sh
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-maps
```

Apps with `app.packages: all` find it by themselves. Others add it to the `features`
of `createApp`.

## A first map

This puts a building on a map on its own page, and needs no backend plugin:

1. Install the plugin as above, and the [places plugin](../places/README.md) if you don't have it.
2. [Make a key](#keys) for the Maps Embed API, and add it with the
   [content security policy](#content-security-policy):

   ```yaml
   # app-config.yaml
   maps:
     embed:
       apiKey: ${MAPS_EMBED_API_KEY}
   backend:
     csp:
       frame-src: ["'self'", 'https://www.google.com']
   ```

3. Give a building in your catalog an address:

   ```yaml
   apiVersion: places.beverts312.io/v1alpha1
   kind: Place
   metadata:
     name: example-house
   spec:
     type: building
     owner: group:default/home
     address:
       city: Springfield
       region: IL
       country: US
   ```

4. Restart Backstage and open the building. Its page has a card called **Map**.

For all of them on one map, go on with [the page](#the-page).

## Media assets

1. Set `maps.media.enabled: true`, after reading [what is sent to Google](#what-is-sent-to-google).
2. For a map on the page of each asset, add `maps.embed.apiKey` as for [a first map](#a-first-map).
3. For [collections](#the-tab-of-collections) and [`/map`](#the-page), install the
   [backend plugin](../maps-backend/README.md), and add `maps.javascript.apiKey` and `maps.javascript.mapId`.
   A key for the geocoder isn't needed.
4. Run **Extract metadata** on assets that had none so far, as only that finds the location in the file. Editors
   can also [set one](../media/README.md#editing-an-asset).

## Configuration

Everything is optional. Without a key, its maps don't show and nothing is sent to Google.

```yaml
# app-config.yaml
maps:
  # Maps on entity pages.
  embed:
    apiKey: ${MAPS_EMBED_API_KEY}
  # The page with everything on one map, and the tab of collections. The backend plugin, maps-backend, uses the
  # key.
  javascript:
    apiKey: ${MAPS_JAVASCRIPT_API_KEY}
    mapId: ${MAPS_MAP_ID}
  # Finds the coordinates of addresses for that page. Only the backend plugin uses it.
  geocoding:
    apiKey: ${MAPS_GEOCODING_API_KEY}
  # Whether to show people too, which sends their locations to Google. Off by default.
  people:
    enabled: false
  # Whether to show media assets, which sends their coordinates to Google. Off by default.
  media:
    enabled: false
```

### What is sent to Google

Whenever a map on an entity page loads, the browser sends Google:

- the address, location or coordinates, but not the name of the building, person or asset;
- the URL of your app, but not of the page; and
- what every request has, such as the IP address of the viewer.

For the page with everything, the
[backend plugin](../maps-backend/README.md#what-is-sent-to-google) sends the addresses. The browser
then loads the map around them, but doesn't send names.

These can be home addresses, so `maps.people.enabled` is off by default. With it on, everyone who
may see a person with a location also sends that location to Google by opening the person's page.
Photos often show where someone lives too, and more exactly. So `maps.media.enabled` is also off by
default, and does the same for the pages of media assets. The map of a collection sends the
coordinates of all its assets that the user may view.

### Keys

Make a separate key for each API, so that each can do as little as possible. Only the first is
needed for maps on entity pages.

| Key                      | API to enable and limit it to | Also limit it to                                     | Who can read it       |
| ------------------------ | ----------------------------- | ---------------------------------------------------- | --------------------- |
| `maps.embed.apiKey`      | Maps Embed API                | The URL of your app                                  | Everyone with the app |
| `maps.javascript.apiKey` | Maps JavaScript API           | The URL of your backend                              | Everyone with the app |
| `maps.geocoding.apiKey`  | Geocoding API                 | The IP address of the backend, if it has a fixed one | Only the backend      |

1. In the [Google Cloud console](https://console.cloud.google.com/google/maps-apis), choose or
   make a project with billing, and enable the API.
2. Under **Keys & Credentials**, create a key.
3. Under **API restrictions**, choose only that API.
4. For the first two, choose **Websites** under **Application restrictions**, and add the URL of
   your app with its scheme and without a path, such as `https://backstage.example.com`. For
   development, add `http://localhost:3000` too, or better, make another key for it.
5. For the page with one map, also make a map ID of the type JavaScript under **Map management**.

### Costs

Embedded maps are free. The other two APIs have a number of free requests each month, and cost
money after that; see [Google's prices](https://developers.google.com/maps/billing-and-pricing/pricing).

| Opening this                               | Counts as one request to | And                                                                 |
| ------------------------------------------ | ------------------------ | ------------------------------------------------------------------- |
| A building, person or asset                | Maps Embed API, free     |                                                                     |
| `/map`, or the **Map** tab of a collection | Maps JavaScript API      | At `/map`, the Geocoding API for each address that isn't cached yet |

Choosing something else under **Show**, zooming and moving the map don't count again. Before you use them:

- Lower the **quotas** of each API to what you expect to use. This is what stops requests.
- Add a **budget alert** under Billing. It only sends an email, and stops nothing.

### Content security policy

Browsers only show the embedded maps if the app allows them:

```yaml
# app-config.yaml
backend:
  csp:
    frame-src: ["'self'", 'https://www.google.com']
```

This is for the whole app, and lets its pages have frames from `www.google.com`. It doesn't let
Google's scripts run in the app itself. If you already have `frame-src`, add the host to it.

The page with everything has its map in a frame from the backend. If that isn't at the same URL as
your app, add its URL to `frame-src` too. Nothing else has to be allowed, as Google's script only
runs [in the frame](#why-the-map-is-in-a-frame).

## The page

`/map` has every building and person that the user may see, on a map and in a list. It needs:

1. the [backend plugin](../maps-backend/README.md), with `maps.geocoding.apiKey`;
2. `maps.javascript.apiKey` and `maps.javascript.mapId`, or it only has the list; and
3. to be turned on:

   ```yaml
   # app-config.yaml
   app:
     extensions:
       - page:maps
   ```

The list is collapsed beside the map until someone opens it with **List**, or opens `/map?list=shown`.
Without the map, it is always open.

People are only there with `maps.people.enabled`. What was only found as a city, region or
country has a round, dashed marker instead of a pin, which is larger for wider areas. Those in the
same area share one marker with a count. The list says how exactly each was found, so you can
notice a wrong match.

With `maps.media.enabled`, **Media** under **Show** has every media asset with a
[location](../media-common/README.md#location) that the user may view, instead of places and people.
They are only loaded, and their coordinates sent to Google, once someone chooses that or opens
`/map?type=media`. Assets that are close together share a marker, as in
[the tab of collections](#the-tab-of-collections). Media alone needs no key for the geocoder.

Google can find something else here than on an entity page, as that is another service. `Georgia` is
the state there and the country here, so [write enough](#writing-a-location).

### Why the map is in a frame

An interactive map needs Google's script. In the app, that could do everything that the user can.
So it runs in a sandboxed frame with a content security policy of its own, which has no access to
the app, the user's session or the names of what is on the map. It gets the coordinates, the
addresses in the labels and how many are at each. The policy of your app stays as it is.

In the browser's console, Google's script may complain that it was blocked from accessing a frame.
That is the sandbox at work, and the map works without it.

## The tab of collections

With `maps.media.enabled`, the page of each `MediaCollection` has a **Map** tab, with a map and a
list of its assets that have a [location](../media-common/README.md#location). Assets that are close
together share a marker with their number, which splits when you choose it or zoom in. Once it can't,
choosing it shows cards with the thumbnails of its assets. These need the
[media plugin](../media/README.md), and are icons without it. The app loads them, and not the frame
with the map, so Google's script never gets them. The tab says
how many of the assets have a location, and counts only those that the user may view.

It needs the [backend plugin](../maps-backend/README.md), and `maps.javascript.apiKey` and
`maps.javascript.mapId`, or it only has the list. Nothing has to be looked up, so it needs no key for
the geocoder. Google is only asked for a map, and sees the coordinates, once someone opens the tab
of a collection with such assets.

It is `entity-content:maps/collection`. To leave it out, but keep the maps on the pages of assets:

```yaml
# app-config.yaml
app:
  extensions:
    - entity-content:maps/collection: false
```

## The card

The card is `entity-card:maps/location`, which can be configured or turned off under
`app.extensions`. This puts it below the address or location that it shows:

```yaml
# app-config.yaml
app:
  extensions:
    - entity-card:places/overview
    - entity-card:people/details
    - entity-card:media/metadata
    - entity-card:maps/location
```

## Writing a location

A person's `spec.details.location` can be as exact as you know, or as you want to share:

| You know    | Write                                   | On `/map`                     |
| ----------- | --------------------------------------- | ----------------------------- |
| The address | `1 Example Street, Springfield, IL, US` | A pin                         |
| The city    | `Denver, CO, US`                        | A marker, "In Denver…"        |
| The state   | `Colorado, US`                          | A marker, "Somewhere in…"     |
| The country | `France`                                | A larger one, "Somewhere in…" |

For a building, fill in the fields of `spec.address` that you know, and leave out the others.

On an entity page, Google picks a zoom that fits what it finds: a whole country, state or city, or
the block around a street address.

### Fixing a wrong match

If the text is vague, Google can find another place with that name, or a business or landmark, and
show that as if it were exact. The list on `/map` says how exactly each was found, so look for a
city that was found as an address, or the other way around. Then write enough to find only one
place:

| Instead of    | Write                               | As Google may find         |
| ------------- | ----------------------------------- | -------------------------- |
| `US`          | `United States` or `USA`            | A branch of US Bank        |
| `Springfield` | `Springfield, IL`                   | A museum in another state  |
| `Georgia`     | `Georgia, US` or `Tbilisi, Georgia` | The state, not the country |

`US` is fine after a city or state, as in `Denver, CO, US`.

The map has the new text as soon as the catalog does, as a changed address is looked up again.
What is **Not found** was sent to Google, which has nothing for it.

What says **Couldn't look up** may have a fine address, but Google gave no answer, and the page has an
alert with how many there are. Without `maps.geocoding.apiKey`, that is everything that isn't cached. With
it, the log of the backend says why, such as that Google refused the key. That happens if it is limited to
websites, like the [other two keys](#keys): the Geocoding API doesn't take those. Failed lookups are
tried again the next time someone opens the page.

## Development

Run `yarn start` in `packages/dev-backend`, and then here. It has made-up buildings and people at
every precision, and a [fake geocoder](../../packages/dev-backend/README.md#fake-geocoder), so it
needs no key and sends nothing to Google. `/map` then only has its list.

For real maps, put keys that allow `http://localhost:3000` and `http://localhost:7007` in
`app-config.local.yaml` in the root folder, which git ignores, and add
`--config ../../app-config.local.yaml` to both commands.

The e2e tests and `frameScript.test.ts` have a stand-in for Google's script
(`e2e-tests/fakeGoogleMaps.js`). If you use more of Google's API in the frame, add it there. Run the
e2e tests from the root folder with:

```sh
E2E_ONLY=maps CI=1 yarn test:e2e --project=@beverts312/backstage-plugin-maps
```
