# Decision record: a real console through the Protect API

- **Date:** 2026-12-31
- **Issue:** [#365](https://github.com/beverts312/backstage-v2/issues/365), part
  of the [Protect epic](https://github.com/beverts312/backstage-v2/issues/364)
- **Setup:** Protect 7.4.119 and Network 11.1.65 on a UniFi Dream Router 7
  (`UDR7`), read from the production container. One third-party camera, one
  sensor (`UFP-SENSE`), and no floodlights
- **Status:** done. What [was not tried](#not-tried) was cut, and follows
  Ubiquiti's documentation

## Decision

Use the official API. Its connection works with what `ubiquiti-node`
already has: the console's certificate and the `X-API-KEY` header, for requests
and for both WebSockets.

## What was seen

The recorded responses are in [`official-api/`](official-api). IDs, names, MAC
addresses and the text for doorbells were replaced.

| Seen                                                                                              | What it means for the plugins                                                                     |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| The key in `ubiquiti.consoles`, made in the Network application, also works for Protect           | `apiKey` in `protect.consoles` can stay optional                                                  |
| A key of an admin with full access may change things: a `PATCH` with a camera's own name gave 200 | That the plugins only read depends on their code, unless the key is of an admin who can only view |
| A wrong key gives 401                                                                             | As for Network                                                                                    |
| `/v1/nvrs` gives one object, not a list                                                           | Don't expect an array                                                                             |
| The `ratelimit-policy` header says 10 requests in 1 second                                        | Enough for reading the lists. A page with many snapshots could reach it                           |
| Both WebSockets open and answer a ping                                                            | The pings of `UbiquitiConsoleConnection` can tell that a console is gone                          |
| A device update has only some of the fields, and can come when nothing changed                    | Merge it, and don't tell anyone if nothing is different                                           |
| The camera sent such an update about once a minute, without anything to tell                      | It costs nothing, as long as only differences are passed on                                       |
| The camera is also in Network's list of clients, with the same MAC address                        | `client-mac` can connect the two                                                                  |

## Third-party cameras

Protect lists them with the others. The one here:

- **Has no snapshot.** The request gives a 500 with `UNKNOWN_ERROR`, or a 400 with
  `highQuality=true`. The page has to say that there is no image, and not that
  the console is offline.
- **Has no smart detection,** and no video modes.
- **Isn't made by Ubiquiti,** so `vendor: Ubiquiti` would be wrong. Nothing says
  outright that a camera is third-party. Its `guid` is `null`, but whether that
  is so for UniFi cameras too is not known.
- **May not send motion.** Nobody walked past it during the recording, so this
  wasn't tested.

## A sensor

It was moved and held over steam, for 15 minutes of recording. What it sent is in
[`sensor-messages.json`](official-api/sensor-messages.json), and a test replays it.

| Seen                                                                                   | What it means for the plugins                                             |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Temperature, humidity and light come together, every 5 minutes                         | What is shown can be that old                                             |
| Motion came as a device update and as an event, and both ended after about 90 seconds  | Either would do. The plugin uses the device                               |
| Moving it also gave a `sensorTamper` event, whose end is its start                     | The event doesn't say when tampering is over                              |
| `tamperingDetectedAt` was still set 8 minutes later                                    | It can't be a warning for as long as it is set, so it is one for 24 hours |
| With the mount `none`, `isOpened` is `null`, though `featureFlags.open` is there       | Only one on a door, window or garage door has a contact                   |
| `leakDetectedAt` is `null` without a leak, and `leakSettings` says which probes are on | `null` is dry                                                             |
| Its times were about a second ahead of the backend's clock                             | A time can be in the future                                               |
| Battery and signal come every minute, also when nothing changed                        | Only differences are passed on                                            |
| A WebSocket can open, say `Too many requests`, and close with code 4500                | The limit counts these too. To the plugin it is a lost connection         |

## Not tried

This was cut when the epic was closed on 2026-12-31. The code follows Ubiquiti's
documentation here, and no real device has confirmed it. If you have one, add what
you see.

**With a sensor:**

- When is `leakDetectedAt` cleared, and does a leak event end when it is dry?
- What does it send when it is on a door, and when a measurement is turned off?
- Is `tamperingDetectedAt` ever cleared?

**With a UniFi camera:**

- Do snapshots work?
- Does one with smart detection still send plain `motion` events?
- Can a doorbell be recognized?

**With a key of an admin who can only view:**

- Can it read everything, and is it refused for changes?

**With more time, or a restart:**

- How often do the WebSockets drop? In a recording of 10 minutes, neither did.
- Are `id` and `mac` the same after a restart, an update, and removing and
  adopting a device again?

**Other:**

- A floodlight
- The minimum of 7.2, as this console has a later version
