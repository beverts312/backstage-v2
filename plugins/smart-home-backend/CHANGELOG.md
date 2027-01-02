# @beverts312/backstage-plugin-smart-home-backend

## 0.3.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-smart-home-common@0.3.1
  - @beverts312/backstage-plugin-smart-home-node@0.3.1

## 0.3.0

### Minor Changes

- [`c950470`](https://github.com/beverts312/backstage-v2/commit/c9504702f795e90e6ed6e0441ef4bf79d3e879df) Thanks [@beverts312](https://github.com/beverts312)! - A device says when someone last opened or moved it, in `diagnostics.tamperedAt`. That is a warning, and under **Needs attention**, for 24 hours, as UniFi Protect keeps the time of it.

### Patch Changes

- Updated dependencies [[`c950470`](https://github.com/beverts312/backstage-v2/commit/c9504702f795e90e6ed6e0441ef4bf79d3e879df)]:
  - @beverts312/backstage-plugin-smart-home-common@0.3.0
  - @beverts312/backstage-plugin-smart-home-node@0.3.0

## 0.2.0

### Minor Changes

- [`a4814d8`](https://github.com/beverts312/backstage-v2/commit/a4814d883b94e9d5fcc49adc2b24836f472e8746) Thanks [@beverts312](https://github.com/beverts312)! - Something that is only a sensor has its diagnostics, such as its battery, also if its provider has `readings`. There is a new one, `mountedOn`.

- [`c02644a`](https://github.com/beverts312/backstage-v2/commit/c02644af401e7ad3bc370e717142f13680305adc) Thanks [@beverts312](https://github.com/beverts312)! - Everyone who asks for a snapshot of the same camera within 5 seconds gets the same image, so many at once are one request to the vendor. Each is still checked and in the audit log. What isn't an image, or is over 20 MB, isn't passed on. A `DeviceError` can have the status 503, for a device that is offline.

### Patch Changes

- [`6c3f0db`](https://github.com/beverts312/backstage-v2/commit/6c3f0db613d361774e81db43d214663c6d5c8161) Thanks [@beverts312](https://github.com/beverts312)! - The state of a device of the type `recorder` takes `smart-home.camera.read`. Before, everyone who may see lights could see it.
- Updated dependencies [[`b1ff8fb`](https://github.com/beverts312/backstage-v2/commit/b1ff8fb3fa1bbeffbd551729b18fda54587e8b44), [`6c3f0db`](https://github.com/beverts312/backstage-v2/commit/6c3f0db613d361774e81db43d214663c6d5c8161), [`a4814d8`](https://github.com/beverts312/backstage-v2/commit/a4814d883b94e9d5fcc49adc2b24836f472e8746), [`c02644a`](https://github.com/beverts312/backstage-v2/commit/c02644af401e7ad3bc370e717142f13680305adc)]:
  - @beverts312/backstage-plugin-smart-home-node@0.2.0
  - @beverts312/backstage-plugin-smart-home-common@0.2.0

## 0.1.0

### Minor Changes

- [`3ba073d`](https://github.com/beverts312/backstage-v2/commit/3ba073d76d02d85dd804d557a443205a45c7f955) Thanks [@beverts312](https://github.com/beverts312)! - Add `smart-home-backend`, one API to see and control the devices of every vendor. It has permissions and
  audit events for each capability, live updates, snapshots and live video of cameras, and the actions
  `smart-home:get-state` and `smart-home:set-state`. Vendors connect to it with a `DeviceProvider`, by
  the extension point in `smart-home-node`. `smart-home-common` has the client.

- [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: Govee lights are now devices of the smart home plugin. `smart-home-backend-module-govee`
  connects them, and replaces `govee`, `govee-backend` and `govee-common`, which get no more releases.

  - Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its
    backend and `smart-home-backend-module-govee`, and remove the three old packages. The settings in
    `govee` stay the same.
  - Lights are entities of kind `Device` instead of `Resource`, so their refs change. The old ones go
    away by themselves. Put the new ones in their rooms again.
  - `smart-home.light.control` is needed to control them, instead of `govee.state.control`.
  - Templates and agents use `smart-home:set-state` instead of `govee:set-state`.
  - `GoveeEntityProvider` is now `createGoveeEntityProvider`.

  The page of a device shows its ID, and its Bluetooth MAC address if that is known. A `DeviceProvider` can
  say why a single device has no state, and `readDeviceCatalogConfig` takes a default frequency.

- [`8aace7c`](https://github.com/beverts312/backstage-v2/commit/8aace7cf1da2b33256336709dbfe9f1b4b96cc6d) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: Nest thermostats are now devices of the smart home plugin. `smart-home-backend-module-nest`
  connects them, and replaces `nest`, `nest-backend` and `nest-common`, which get no more releases.

  - Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its
    backend and `smart-home-backend-module-nest`, and remove the three old packages. The settings in
    `nest` stay the same, but `nest.admins` is no longer used.
  - They are entities of kind `Device` instead of `Resource`, so their refs change. The old ones go away by
    themselves. Put the new ones in their rooms again: the rooms in the Google Home app are suggested.
  - `smart-home.thermostat.control` is needed to control them, instead of `nest.state.control`. What they
    measure is also a sensor, with `smart-home.sensor.read`.
  - Templates and agents use `smart-home:set-state` instead of `nest:set-state`, with the same inputs in
    `thermostat`.
  - `NestEntityProvider` is now `createNestEntityProvider`, and `nest-node` has the types that were in
    `nest-common`.

  The action `smart-home:set-state` takes one `temperature` for a thermostat that only heats or cools, or
  `heat` and `cool`, with their `unit`, instead of `heatCelsius` and `coolCelsius`.

- [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2) Thanks [@beverts312](https://github.com/beverts312)! - Put many smart home devices in rooms at once, on `/smart-home`: select those that are in no room and choose
  one, or accept what their vendors suggest. It is one commit in the repo of the catalog, with the new
  `PUT /placements` of the places backend.

  - Every `Device` that is in no place can be put in one on its page, whatever its type.
  - `placesApiRef` and `PlacesClient` are now in `places-react`, with a dialog and hooks for other plugins.
    `places` still exports the first two.
  - **BREAKING**: `PlacesApi.setPlace` is now `setPlaces`, which takes a list. Upgrade the places backend with
    the frontend.

- [`54c4577`](https://github.com/beverts312/backstage-v2/commit/54c45770b01589a4df17c778958a5f181b0658ba) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: The smart home plugin replaces the sensors plugin. The packages `sensors`, `sensors-backend`,
  `sensors-common`, `sensors-node` and `sensors-backend-module-nest` get no more releases.

  - Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home) and its backend,
    and remove the old packages. The card, the layers on floor plans and the readings of a room look the same.
  - `smart-home.sensor.read` replaces `sensors.reading.read`. In the config, `smartHome.access.sensor.readers` and
    `smartHome.admins` replace `sensors.readers` and `sensors.admins`, `smartHome.staleAfter` replaces
    `sensors.staleAfter`, and `smartHome.temperatureUnit` replaces `sensors.temperatureUnit`.
  - Sensors are entities of kind `Device`, with their provider and ID in `spec`. The annotation
    `sensors.beverts312.io/id` is no longer used. Entities that you wrote by hand have to be changed.
  - What a sensor measures comes from its provider. To leave a measure out of `spec.measures` no longer hides it.
  - Links to a floor plan with a layer have `?layer=smart-home/temperature` instead of `?layer=sensors/temperature`.
  - A `SensorProvider` is now a `DeviceProvider` with `readings`, and `createDeviceEntity` replaces
    `createSensorEntity`. `smart-home-node` has a
    [guide](https://github.com/beverts312/backstage-v2/blob/main/plugins/smart-home-node/docs/sensors.md), and
    `FakeSensorProvider` in `/testUtils`.

  `POST /devices/by-refs` can now be asked for only some `capabilities`, and devices with readings have
  `staleAfterMs`.

### Patch Changes

- [`6033559`](https://github.com/beverts312/backstage-v2/commit/603355979e00b062e5e95cd611cbd7620c0c9927) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: Philips Hue lights, plugs, rooms and zones are now devices of the smart home plugin.
  `smart-home-backend-module-hue` connects them, and replaces `hue`, `hue-backend` and `hue-common`, which get
  no more releases.

  - Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its
    backend and `smart-home-backend-module-hue`, and remove the three old packages. The settings in
    `hue.bridges` and `hue.catalog` stay the same.
  - They are entities of kind `Device` instead of `Resource`, so their refs change. The old ones go away by
    themselves. Put the new ones in their rooms again: Hue's own rooms are suggested.
  - `smart-home.light.control` is needed to control lights, rooms and zones, and `smart-home.switch.control` for
    smart plugs, instead of `hue.state.control`.
  - Templates and agents use `smart-home:set-state` instead of `hue:set-state`.
  - `HueEntityProvider` is now `createHueEntityProvider`, and `hue-node` has the types that were in
    `hue-common`. In it, a smart plug has the type `plug` instead of `light`.

  While some devices of a vendor can't be reached, one that is missing no longer shows as unknown.

- Updated dependencies [[`3ba073d`](https://github.com/beverts312/backstage-v2/commit/3ba073d76d02d85dd804d557a443205a45c7f955), [`a2aa012`](https://github.com/beverts312/backstage-v2/commit/a2aa012de04e0b6586a467be05e2e08052f613e5), [`4e86a08`](https://github.com/beverts312/backstage-v2/commit/4e86a08fd1a2954d6c2e4eab548c60e5ed4fef27), [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46), [`1e3f1c1`](https://github.com/beverts312/backstage-v2/commit/1e3f1c1687b6fc7794892175e5265150711c7fe5), [`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944), [`5b3c3d0`](https://github.com/beverts312/backstage-v2/commit/5b3c3d06fb6307f08aadb58177370ffc6d61490d), [`a606578`](https://github.com/beverts312/backstage-v2/commit/a6065780084f058f0f21f2789e96f1da28d41bce), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2), [`54c4577`](https://github.com/beverts312/backstage-v2/commit/54c45770b01589a4df17c778958a5f181b0658ba)]:
  - @beverts312/backstage-plugin-smart-home-common@0.1.0
  - @beverts312/backstage-plugin-smart-home-node@0.1.0
