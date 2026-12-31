# smart-home-backend-module-kasa

Connects TP-Link Kasa plugs, power strips, wall switches and dimmers to the
[smart home plugin](../smart-home-backend/README.md), to see and switch them on its page, entity pages and
floor plans, from templates and by AI agents. It talks to them over the local network, without TP-Link's cloud.

## Installation

Set up the [smart home backend](../smart-home-backend/README.md#install) and
[page](../smart-home/README.md#installation) first. The catalog needs
[catalog-backend-module-smart-home](../catalog-backend-module-smart-home/README.md) for `Device` entities.

```sh
yarn --cwd packages/backend add @beverts312/backstage-plugin-smart-home-backend-module-kasa
```

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-kasa'),
);
```

Then [connect your devices](../kasa-node/README.md#connecting-your-devices).

## What to know

- **The devices are those in the catalog** with `spec.provider: kasa`. UniFi says where they are, by MAC address.
  Both are read every 30 seconds, so a device that gets another address is found again.
- A plug, power strip or wall switch is a `switch`, and a dimmer a `light`.
  [Each has its own permission](../smart-home-backend/README.md#permissions). This goes by what the device says it
  is, and not by its entity.
- **[What is protected](../kasa-node/README.md#5-protect-what-must-stay-on) can't be switched**, by anyone or
  anything. This is checked by the smart home backend, and again before a command is sent.
- While UniFi can't be reached, devices are looked for where they last were. After Backstage restarts, they stay
  offline until UniFi answers.
- A change made at the wall shows after the next poll, within 10 seconds unless `kasa.pollInterval` says otherwise.
- Switching a strip takes a command for each outlet. If a later one fails, the change counts as failed, although
  the first ones worked.
- A Wi-Fi signal below -75 dBm is weak: changes can fail or take longer.

## A template

[`switches-template.yaml`](../../packages/dev-backend/examples/switches-template.yaml) turns plugs, strips and wall
switches of any vendor on or off, and [`lights-template.yaml`](../../packages/dev-backend/examples/lights-template.yaml)
is for lights and dimmers. Copy them to where your catalog reads templates from, and change their `spec.owner`.

## If something is wrong

The [guide to connect devices](../kasa-node/README.md#6-say-who-may-switch-the-rest) has a table of problems.
