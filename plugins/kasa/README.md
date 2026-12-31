# @beverts312/backstage-plugin-kasa

Controls for TP-Link Kasa plugs, power strips, wall switches and dimmers in Backstage.
Built on the new frontend system.

![The card of a power strip on its entity page](docs/controls.png)

## Getting started

From no config to a template that switches your devices.

### 0. Check that yours can work

This is for Kasa plugs, power strips, wall switches and dimmers. Bulbs, light strips
and Tapo devices are not supported, nor are Kasa devices whose firmware needs a
TP-Link login. That depends on the firmware and not only on the model.
[A script](../kasa-node/docs/real-devices.md#checking-the-devices) says which of yours
need one, and which models we have.

- **A firmware update can add that login**, and there is no way back. Turn off automatic
  updates in the Kasa app.
- **Anyone on your network can switch these devices**, with or without Backstage, as they
  have no password. Consider a network of their own that Backstage can reach.

### 1. Install the plugins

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

The app in this repository has all of this.

### 2. Connect UniFi

The addresses of the devices come from a UniFi console, which has to know them as
clients. [Connect it](../ubiquiti-node/README.md#connecting-a-console), and restart the
backend. Your site is then in the catalog if you also have the
[ubiquiti](../ubiquiti/README.md) plugin.

### 3. Add your devices to the catalog

[Import a device](../ubiquiti/README.md#4-import-a-client) from the **Clients** tab of
its site, and turn on **Kasa device** in the dialog. For a device that is in the catalog
already, add the annotation `kasa.beverts312.io/device: 'true'` to its file. You can also
write the entity yourself, with the MAC address that is in the Kasa app:

```yaml
metadata:
  name: coffee-machine
  title: Coffee machine
  annotations:
    ubiquiti.beverts312.io/client-mac: '00:00:5e:00:53:31'
    kasa.beverts312.io/device: 'true'
```

Once the catalog has read that, the device is at `/kasa` within a minute, and on its
entity page. You can see it, but nobody can switch it yet.

### 4. Protect what must stay on

**Do this before the next step.** Add `kasa.beverts312.io/protected: 'true'` to a device
that must never be switched from Backstage, or the numbers of the outlets of a strip,
such as `'1,3'`. Not even admins, templates or AI agents can then switch it. Think of:

- a fridge or freezer
- medical devices
- the router, access points and switches, without which Backstage can't turn anything
  back on
- the computer that runs Backstage
- heaters, irons and whatever else is dangerous to turn **on** with nobody there

It prevents accidents, and [doesn't stop someone who can edit the
catalog](../kasa-backend/README.md#protecting-devices).

### 5. Say who may switch the rest

```yaml
kasa:
  admins:
    - group:default/home
```

This is read by this repository's permission policy. With another policy,
[decide there](../kasa-backend/README.md#who-may-do-what) who gets
`kasa.state.control`. Restart the backend, open `/kasa`, and switch a lamp.

If something is wrong:

| You see                          | Because                                                                                                                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| the device is not there          | its entity lacks one of the two annotations, or the catalog hasn't read it yet. The backend log names those without a MAC address                                                          |
| "Offline", and it never answered | UniFi doesn't have it as a client, the backend can't reach it, or it needs a TP-Link login. The backend log says why. If Backstage is in Docker, try the script of step 0 in the container |
| the switches are disabled        | you are not in `kasa.admins`, or the device is protected, which it then says                                                                                                               |
| "Kasa is not available"          | the backend can't be reached, or doesn't have the plugin                                                                                                                                   |

### 6. Add a template

Copy [`kasa-template.yaml`](../../packages/dev-backend/examples/kasa-template.yaml)
to where your catalog reads templates from, and change its `spec.owner`. The action it
uses needs `kasa` in
[`backend.actions.pluginSources`](../kasa-backend/README.md#templates-and-ai-agents).
AI agents of admins can then switch devices too.

Open **Create**, choose **Switch Kasa devices**, pick some and run it. You have to be in
`kasa.admins`: templates run as the user who starts them. For anyone else the step fails
with `403 Forbidden`, as it does for a protected device.

## The page

![All devices on one page](docs/page.png)

`/kasa` has all devices with the same controls, and links to their entities. Search
finds the names of devices and of outlets. There are filters for what is on, what is
offline, and what has a weak Wi-Fi signal. An offline device is never in the first, as
it isn't known whether it is on.

With the [lights](../lights/README.md) plugin, the same devices are also on its page
(`devices:kasa`), `/devices`.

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

## On floor plans

With the [places](../places/README.md) plugin, the Floor plan tab of a building or room
has a **Kasa** layer, which shows live what is switched on.

![The Kasa layer on a floor plan](docs/plan.png)

Clicking a device on the plan opens an overlay with its controls.

- **A room** says how many of its devices are on, such as "2 of 5 on". Each outlet of a
  power strip counts as one.
- **An offline device** counts as offline, not as off. A strip that never answered counts
  as one, as it isn't known how many outlets it has.
- A room without Kasa devices has no color or value.

Put devices in a room [as anything else](../places/README.md). To open a plan with the
layer, link to `/catalog/default/place/<building>/plan?layer=kasa/devices`.

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md#fake-kasa-devices),
which has fake devices, and `yarn start` here. Then open `/kasa`,
`/create` for the example template, or
`/catalog/default/resource/example-kasa-strip`. Some of them are in the house at
`/catalog/default/place/example-house/plan?layer=kasa/devices`.

The e2e tests also run in CI. To run only them, from the root directory:

```sh
E2E_ONLY=kasa yarn test:e2e --project=@beverts312/backstage-plugin-kasa
```
