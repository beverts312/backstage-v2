# @beverts312/backstage-plugin-maps

Shows where things in the Backstage catalog are, on Google Maps.

So far it only has the configuration. Maps on the pages of
[buildings](../places/README.md) and [contacts](../contacts/README.md) come next, and then a page
with all of them.

## Installation

```sh
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-maps
```

Apps with `app.packages: all` find it by themselves. Others add it to the `features`
of `createApp`.

## Configuration

Everything is optional. Without a key, its maps don't show and nothing is sent to Google.

```yaml
# app-config.yaml
maps:
  # Maps on entity pages.
  embed:
    apiKey: ${MAPS_EMBED_API_KEY}
  # Not used yet: the page with everything on one map.
  javascript:
    apiKey: ${MAPS_JAVASCRIPT_API_KEY}
    mapId: ${MAPS_MAP_ID}
  # Not used yet: finds the coordinates of addresses, in the backend.
  geocoding:
    apiKey: ${MAPS_GEOCODING_API_KEY}
  # Whether to show contacts too, which sends their locations to Google. Off by default.
  contacts:
    enabled: false
```

### Keys

Make a separate key for each API, so that each can do as little as possible. Only the first is
needed for maps on entity pages.

| Key                      | API to enable and limit it to | Also limit it to                                     | Who can read it       |
| ------------------------ | ----------------------------- | ---------------------------------------------------- | --------------------- |
| `maps.embed.apiKey`      | Maps Embed API                | The URL of your app                                  | Everyone with the app |
| `maps.javascript.apiKey` | Maps JavaScript API           | The URL of your app                                  | Everyone with the app |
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
Before you use them:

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
