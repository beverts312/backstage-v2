# @beverts312/backstage-plugin-kasa

Controls for TP-Link Kasa plugs, power strips, wall switches and dimmers in Backstage.
Built on the new frontend system.

![The card of a power strip on its entity page](docs/controls.png)

## Installation

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-kasa
yarn --cwd packages/backend add @beverts312/backstage-plugin-kasa-backend
```

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-kasa-backend'));
```

Apps that use package discovery (`app.packages: all`) pick up the frontend plugin
automatically. For live updates, install `@backstage/plugin-signals` and its backend
too. Without them, the state is refreshed every 30 seconds.

Then [connect your devices](../kasa-backend/README.md#connecting-devices),
[protect](../kasa-backend/README.md#protecting-devices) what must stay on, and say
[who may switch the rest](../kasa-backend/README.md#who-may-do-what).

## The page

![All devices on one page](docs/page.png)

`/kasa` has all devices with the same controls, and links to their entities. Search
finds the names of devices and of outlets. There are filters for what is on, what is
offline, and what has a weak Wi-Fi signal. An offline device is never in the first, as
it isn't known whether it is on.

To leave the page out, add `page:kasa: false` to `app.extensions` in the app config.

## The card

`entity-card:kasa/controls` is on the entity page of every Kasa device: those with
`kasa.beverts312.io/device: 'true'`.

- A plug or wall switch has a switch, a dimmer its brightness too, and a power strip a
  switch for each outlet.
- **An offline device has no switch**, so that it doesn't look like it is off. The card
  says when it was last seen, and whether it was on then.
- What is protected shows whether it is on, but nobody can switch it.
- Users without `kasa.state.control` only see it.
- A Wi-Fi signal below -75 dBm is weak: changes can fail or take longer.

To use the same controls elsewhere, there is `KasaControls`, which takes an `entityRef`.

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md#fake-kasa-devices),
which has fake devices, and `yarn start` here. Then open `/kasa`, or
`/catalog/default/resource/example-kasa-strip`.
