# Sensors of a vendor

How to give the readings of a vendor's sensors to the smart home plugin, and what some vendors
offer. The rest of a provider is in the [README](../README.md#adding-a-vendor).

## Giving readings

A device with the capability `sensor` lists what it can measure, and its provider has `readings`:

```ts
smartHome.addProvider({
  id: 'acme',
  title: 'Acme',
  getStatus: () => 'ok',
  listDevices: async () =>
    (await acme.listDevices()).map(({ id, name }) => ({
      deviceId: id,
      name,
      type: 'sensor',
      capabilities: { sensor: { measures: ['temperature'] } },
    })),
  // Only for what is no reading, such as a battery.
  getStates: async deviceIds =>
    new Map(deviceIds.map(id => [id, { reachable: true }])),
  readings: {
    pollInterval: { minutes: 1 },
    async getKnownReadings() {
      const devices = await acme.listDevices();
      const observedAt = new Date().toISOString();
      return new Map(
        devices.map(({ id, online, celsius }) => [
          id,
          {
            reachable: online,
            readings: online
              ? { temperature: { value: celsius, observedAt } }
              : {},
          },
        ]),
      );
    },
  },
});
```

- **`getKnownReadings`** has every sensor, and is called every `pollInterval`, not when someone looks. Set
  it by the vendor's limits. If the vendor can't be asked, let it throw: the last readings stay, and
  the sensors show as unreachable.
- **If something else already asks the vendor**, such as what controls its devices, use what that knows, as
  [Nest](../../smart-home-backend-module-nest/README.md) does. Then polling costs no requests.
  `observedAt` is when that was last right, and not the time of the poll.
- **`subscribe`** is for vendors that push. An event with `readings` has the whole new state of what changed,
  so that a push doesn't cost a request. `getKnownReadings` is still polled, as pushes get lost, and a
  reading that stays the same has to be confirmed or it becomes stale.
- **`observedAt`** is when a reading was last known to be right. If the vendor says
  when it was measured, or when the sensor last checked in, use that. If it only
  has the current value, use the time of the request while the sensor is
  reachable, and keep the last reading and its time while it isn't. The example leaves
  the reading out instead, which is simpler.
- **Leave out a measure** that has no value. Don't use 0 for it, and don't say that a
  door is closed or a floor is dry unless the vendor does.
- **Units** are °C, % and lux. For a vendor that has °F, there is
  `fahrenheitToCelsius` in [smart-home-common](../../smart-home-common/README.md#readings).
- **Motion that has a start but no end** is `detected` for as long as the vendor
  suggests, and then only has `lastDetectedAt`. The provider keeps that time, and
  tells its listener of the end too.
- **A leak that has a start but no end** stays `detected` until the vendor says that it
  is over, as water doesn't go away by itself. Don't end it after a time, as for motion.
- **`contact`** is only for what opens and closes. If a sensor can be mounted on
  something else, leave it out of `measures` there.

## What vendors offer

The contract was checked against the documented APIs of three vendors in December
2026, without trying them on devices.

| Measure     | UniFi Protect                            | Ring                                                 | Nest               |
| ----------- | ---------------------------------------- | ---------------------------------------------------- | ------------------ |
| Temperature | Sensors, °C                              | Temperature/humidity sensor, air quality monitor, °C | Thermostats, °C    |
| Humidity    | Sensors, %                               | The same, %                                          | Thermostats, %     |
| Light       | Sensors, lux                             | No                                                   | No                 |
| Motion      | Sensors, floodlights, cameras            | Motion sensors, cameras, doorbells                   | Cameras, doorbells |
| Contact     | Sensors on a door, window or garage door | Not checked                                          | No                 |
| Leak        | Sensors that can detect water            | Not checked                                          | No                 |

|                | UniFi Protect     | Ring                                 | Nest                                        |
| -------------- | ----------------- | ------------------------------------ | ------------------------------------------- |
| **Poll**       | `GET /v1/sensors` | `GET /v1/devices?include=status`     | `devices.list`, without motion              |
| **Push**       | WebSocket         | Webhook, for events but not readings | Google Cloud Pub/Sub                        |
| **Limit**      | None documented   | 100 requests a second for an app     | Sandbox: `devices.list` 5 times a minute    |
| **Reachable**  | `state`           | `online`                             | Thermostats only                            |
| **Time**       | Of motion only    | `reported_at`, the last check-in     | Of events only                              |
| **Motion end** | Yes               | Cameras: no. Sensors: in the status  | Only with an `eventThreadState`, as `ENDED` |

### UniFi Protect

The [official API](https://developer.ui.com/protect/v7.4.120/gettingstarted) of the
console on the local network, with an API key.

- `GET /v1/sensors` has everything in one request: `stats.temperature`,
  `stats.humidity` and `stats.light`, whose `value` may be `null`,
  `isMotionDetected` and `motionDetectedAt`. `featureFlags` says what a sensor can
  measure, for `spec.measures`. A value can be `null` for a sensor that has it.
- `/v1/subscribe/devices` pushes changes of devices, and `/v1/subscribe/events`
  motion. A change only has what is different, and can be of several devices at once.
- `isOpened` and `openStatusChangedAt` are for `contact`, if `mountType` is `door`,
  `window` or `garage`. `isOpened` may be `null`.
- A leak has `leakDetectedAt` and `externalLeakDetectedAt`, and a `sensorWaterLeak` event
  with a start and an end, but no field that says whether there is one now. When the
  times are cleared isn't documented.
- A floodlight has its motion in `GET /v1/lights`. A camera's is only in events, so
  the provider has to remember it. While the events are disconnected, leave it out.
  The end of an event can be missed, so end the motion after a while.
- [Its module](../../smart-home-backend-module-protect/README.md) needs no polling, as the
  connection to the console says that the readings are still right. The poll only confirms them.
- Only a camera was tried on a real console. What was, is in
  [protect-node](../../protect-node/docs/official-api.md).

### Ring

The [partner API](https://developer.amazon.com/docs/ring/api-documentation.html), in
the cloud, with OAuth for a registered app.

- **Sensors paired over Z-Wave aren't in it**, such as those of a Ring Alarm base
  station. Those over Amazon Sidewalk are.
- The status has `temperature`, `humidity` and `motion_detection.detected`. Readings
  may be as old as an hour, so the limit for stale readings has to be longer.
  `reported_at` is `null` or 1970 for a sensor that never checked in, so leave out
  its readings.
- Webhooks tell of motion and of crossed thresholds, not of each new reading. They
  need a public URL. Ring says to treat the status as the authority, so polling
  alone also works.
- Camera motion is only an event, with a start but no end; tried with real cameras. It came 0.5 to
  4 seconds after the motion. Skip `motion_detected` with the `sub_type` `glass_break`, which
  isn't motion.
- [Its module](../../smart-home-backend-module-ring/README.md) only has doorbells and cameras. It takes any
  event as a sign that they still come in, so that a reading becomes stale if they don't.
- `ring-client-api` is an unofficial library that signs in as a user. It knows the
  motion and temperature sensors of Ring Alarm, but Ring doesn't document what it
  uses.

### Nest

The [Smart Device Management API](https://developers.google.com/nest/device-access/traits),
in the cloud, with OAuth and a Device Access project.

- Thermostats have `ambientTemperatureCelsius` and `ambientHumidityPercent`. The
  separate temperature sensors aren't among the documented devices.
- Every change is pushed, with the new value. Events may arrive out of order, so
  compare their `timestamp`.
- Motion is only an event, and repeats of it are
  [left out for a while](https://developers.google.com/nest/device-access/api/events).
  So the provider has to remember it, and nothing is known of it after a restart.
- [The limits](https://developers.google.com/nest/device-access/project/limits) are
  for each project and user. Polling once a minute is well within them.
- The Pub/Sub topic has to be your own. Google said it would stop hosting them on
  November 30, 2026.

### What this changed in the contract

- `pollInterval` is set by each provider, as the limits differ this much.
- `subscribe` gives states and not only IDs. With IDs, a burst of motion would use
  up Nest's limit, and asking again wouldn't say anything about motion.
- `observedAt` may be the time that a value was confirmed, as Protect and Nest don't
  say when it was measured.
- `lastDetectedAt` stands on its own, for motion that has no known end.

The first real provider, [Nest](../../smart-home-backend-module-nest/README.md), needed no other
change. It did show that the time of the last request isn't enough for `observedAt`: with
events, Google is only asked once an hour, and no event means that nothing changed.
