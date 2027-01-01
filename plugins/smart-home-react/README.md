# smart-home-react

Controls for the devices of the [smart home plugin](../smart-home-backend/README.md), whoever
makes them.

```tsx
import { DeviceControls } from '@beverts312/backstage-plugin-smart-home-react';

const spec = getDeviceSpec(entity);
return spec?.success ? (
  <DeviceControls
    entityRef={stringifyEntityRef(entity)}
    name={entity.metadata.title ?? entity.metadata.name}
    spec={spec.data}
  />
) : null;
```

It needs an API for `smartHomeApiRef`, which the [smart-home](../smart-home/README.md) plugin adds.

## What it shows

- **A part for each capability** that the device has and the user may see. With several, each has a name.
- **Controls are disabled, and say why**, without the permission to control, for what is protected, and
  while the device is offline. With `variant="compact"`, for lists, they don't say that the user may only
  look, so say that once for the list.
- **Snapshots and live video only when someone asks**, as each is in the audit log. Live video
  stops after 5 minutes, and when the page is hidden. A snapshot isn't kept after the page is left.
- **When a reading is stale**, which means that it no longer says how it is now. Each has its own time, as
  sensors on batteries report them separately.
- **How the device itself is doing**, such as its battery and signal, whether someone
  tampered with it and what it is mounted on, if the user may see all of it. Tampering is a warning for 24 hours, and
  then only a time.

`LightControls`, `SwitchControls`, `ThermostatControls`, `SensorReadings`, `CameraView`, `DeviceHealth`
and `DeviceError` can also be used by themselves. Except for `CameraView`, they check no
permissions: pass `isDisabled`.

## State

`useDevice` has the live state of a device, and a function to change it.

- A change shows at once, and is undone if it fails, together with later ones to the same thing. Another
  outlet, or another capability, isn't affected.
- One request is made at a time, and changes made meanwhile are merged. So a slider can be dragged
  freely.
- It follows signals, and also asks every 30 seconds while the page is visible.
- Devices of the same provider that load at the same time are in one request, so a page can have many.
- If the state can't be loaded, only the last sensor readings stay, as these have a time.

`paces` says when to send changes. Pass the same object each time:

| Capability        | `delayMs`: wait for another change | `intervalMs`: least time between two |
| ----------------- | ---------------------------------- | ------------------------------------ |
| `light`, `switch` | 0                                  | 100                                  |
| `thermostat`      | 1000                               | 0                                    |

```ts
// For lights with a request limit.
const PACES = { light: { intervalMs: 500 } };
```

## Config

```yaml
smartHome:
  # What sensors measure. By default the unit of the thermostat if the device is also
  # one, or else celsius.
  temperatureUnit: fahrenheit
  live:
    # They tell the browser its public address, and learn who watches. This is the default.
    stunServers: ['stun:stun.l.google.com:19302']
```
