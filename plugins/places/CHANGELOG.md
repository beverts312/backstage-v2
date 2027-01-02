# @beverts312/backstage-plugin-places

## 0.6.0

### Minor Changes

- [#653](https://github.com/beverts312/backstage-v2/pull/653) [`d3a83b0`](https://github.com/beverts312/backstage-v2/commit/d3a83b035f334bcab4c597416e17a5c5d01ef933) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: Location and size are no longer read from the YAML of a `Place`. They are only in the places backend, so floor plans need it. **Import** is gone too.

  **Before you upgrade:**

  1. Install `@beverts312/backstage-plugin-places-backend`, if you don't have it.
  2. As someone with `places.layout.write`, open the floor plan of each building and press **Import**, if it is there. It is gone once everything is imported.

  Then every floor plan stays as it is. Without it, rooms and yards that weren't imported show as tiles, without doors, windows, heights or the positions of things, and the units are `m`. Nothing in your YAML is changed, so you can go back to the version before, import, and upgrade again.

  These fields are now ignored: `units`, `outline`, `openings`, `height`, `elevation`, `position`, `size` and `rotation`, and the `floor` of what is in a building's own `contents`. Rooms and outdoor places keep their `floor`. A place that still has ignored fields stays in the catalog, and the backend logs a warning that names them, so you can remove them afterwards.

  The import doesn't copy the `floor` of something in a building's own `contents` that has no position, size or rotation. It is then listed as on no floor, until you put it on the plan in the editor.

  In `places-common`, `getSpecLayout` is gone, `getPlaceSpec` returns no measurements, and `getIgnoredFields` is new. `PlacesProcessor` takes a logger. Update all of these packages together.

### Patch Changes

- Updated dependencies [[`d3a83b0`](https://github.com/beverts312/backstage-v2/commit/d3a83b035f334bcab4c597416e17a5c5d01ef933)]:
  - @beverts312/backstage-plugin-places-common@0.6.0
  - @beverts312/backstage-plugin-places-react@0.6.0

## 0.5.0

### Minor Changes

- [`7c8616e`](https://github.com/beverts312/backstage-v2/commit/7c8616ebfebd3f09e4997ae42721f2cc24cafd3a) Thanks [@beverts312](https://github.com/beverts312)! - Floor plans have two more layers: open doors and windows, and leaks. They are also in the panel of a room. A
  sensor that can't be read is shown as unknown, and a room is only closed or dry if that is known of all its
  sensors.

  A layer can have a `filter`, and is then only offered in buildings and rooms with something it is about. The
  layers for what sensors measure use that. Items on a plan have the `measures` of their entity.

### Patch Changes

- [`5d03940`](https://github.com/beverts312/backstage-v2/commit/5d039405af026adedb863eaf145e8560d40495a1) Thanks [@beverts312](https://github.com/beverts312)! - Export `addressLines` from places-common, which writes an address as on an envelope.
- Updated dependencies [[`5d03940`](https://github.com/beverts312/backstage-v2/commit/5d039405af026adedb863eaf145e8560d40495a1), [`7c8616e`](https://github.com/beverts312/backstage-v2/commit/7c8616ebfebd3f09e4997ae42721f2cc24cafd3a)]:
  - @beverts312/backstage-plugin-places-common@0.5.0
  - @beverts312/backstage-plugin-places-react@0.5.0

## 0.4.0

### Minor Changes

- [`4774b53`](https://github.com/beverts312/backstage-v2/commit/4774b53b414d57a6c4b771b81addeb77ecb24d74) Thanks [@beverts312](https://github.com/beverts312)! - A double click on a room of the floor plan goes to its page, in 2D and 3D.

- [#558](https://github.com/beverts312/backstage-v2/pull/558) [`6bf2488`](https://github.com/beverts312/backstage-v2/commit/6bf24885213b2f2ed596d4dcc261b5dcfb147dd5) Thanks [@beverts312](https://github.com/beverts312)! - Rooms and outdoor places can be drawn, moved and reshaped on the floor plan of a building, by
  dragging or with exact numbers. They snap to each other and to a grid.

- [`4774b53`](https://github.com/beverts312/backstage-v2/commit/4774b53b414d57a6c4b771b81addeb77ecb24d74) Thanks [@beverts312](https://github.com/beverts312)! - A page at `/floor-plan`, with an entry in the sidebar, has the floor plans of all buildings.
  Layers and room sections of other plugins are on it too. To turn it off, set `page:places: false`.

- [`4774b53`](https://github.com/beverts312/backstage-v2/commit/4774b53b414d57a6c4b771b81addeb77ecb24d74) Thanks [@beverts312](https://github.com/beverts312)! - The floor plan can be filtered by type and vendor, in 2D, 3D and the list, with buttons to
  hide and show everything. The annotation `places.beverts312.io/vendor` says who makes
  something that has no plugin of its own.

- [`957bc0e`](https://github.com/beverts312/backstage-v2/commit/957bc0ed88b7ccf9791e4d557d3ebb56f2a9d69d) Thanks [@beverts312](https://github.com/beverts312)! - Clicking something on a floor plan opens an overlay, in 2D and 3D, and a double click goes to its
  page. The overlay has the last
  snapshot and live video of Ring devices, and what sensors and UniFi devices report. Other plugins
  can add theirs with the new `ItemControlsBlueprint`.

- [`5203473`](https://github.com/beverts312/backstage-v2/commit/5203473279fea3ffa82b48cbab9f38aa6ae01790) Thanks [@beverts312](https://github.com/beverts312)! - The floor plan can be edited by keyboard and on a phone. Arrow keys move what is selected,
  Delete removes it, rooms can be drawn by typing numbers, and changes are announced to screen
  readers.

- [`5b47725`](https://github.com/beverts312/backstage-v2/commit/5b4772572c8c14505f767522a4032fc5611ee98e) Thanks [@beverts312](https://github.com/beverts312)! - Routers and access points that are in no place, such as those of UniFi, have the card to put them in one.

- [`b681376`](https://github.com/beverts312/backstage-v2/commit/b6813766e17b47ff96e1f3c872a1dc4a4ec71ce5) Thanks [@beverts312](https://github.com/beverts312)! - Doors, windows, heights and units can be edited on the floor plan of a building. Changing the
  units can convert all measurements.

- [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2) Thanks [@beverts312](https://github.com/beverts312)! - Put many smart home devices in rooms at once, on `/smart-home`: select those that are in no room and choose
  one, or accept what their vendors suggest. It is one commit in the repo of the catalog, with the new
  `PUT /placements` of the places backend.

  - Every `Device` that is in no place can be put in one on its page, whatever its type.
  - `placesApiRef` and `PlacesClient` are now in `places-react`, with a dialog and hooks for other plugins.
    `places` still exports the first two.
  - **BREAKING**: `PlacesApi.setPlace` is now `setPlaces`, which takes a list. Upgrade the places backend with
    the frontend.

### Patch Changes

- [`00ca3c3`](https://github.com/beverts312/backstage-v2/commit/00ca3c3dac919229ac71d5374cbd4057fe4ae492) Thanks [@beverts312](https://github.com/beverts312)! - Floor plans know the vendor of `Device` entities, from their `spec`, and have icons for bridges and
  recorders.

- [#560](https://github.com/beverts312/backstage-v2/pull/560) [`f8b6806`](https://github.com/beverts312/backstage-v2/commit/f8b68069b0ad4152d1a8f0b9bad099f6d34ff6d7) Thanks [@beverts312](https://github.com/beverts312)! - The guide to a first building draws it in the editor. Measurements in YAML are only for apps
  without the backend.

- [`39a3c20`](https://github.com/beverts312/backstage-v2/commit/39a3c20d5738f6f2975396dbbc0f1c17ec1e2729) Thanks [@beverts312](https://github.com/beverts312)! - Offer to set the place of doorbells too, and know Ring as a vendor on floor plans. The devices on `/ring`
  show where they are, or link to where that can be set.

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

- [`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: TP-Link Kasa devices are now devices of the smart home plugin. `smart-home-backend-module-kasa`
  connects them, and replaces `kasa`, `kasa-backend` and `kasa-common`, which get no more releases.

  - Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its
    backend and `smart-home-backend-module-kasa`, and remove the three old packages. `kasa.pollInterval`
    stays, but `kasa.admins` is no longer used.
  - Change the entities by hand to the kind `Device`, as
    [kasa-node](https://github.com/beverts312/backstage-v2/blob/main/plugins/kasa-node/README.md#from-the-old-kasa-plugin)
    says, and allow that kind in the folders they are in. `spec.protected` replaces the annotation
    `kasa.beverts312.io/protected`, and a `Device` that still has that is refused.
  - `smart-home.switch.control` is needed to switch them, and `smart-home.light.control` for dimmers,
    instead of `kasa.state.control`.
  - Templates and agents use `smart-home:set-state` instead of `kasa:set-state`, with `on` and `outlet` in
    `switch`, or `on` and `brightness` in `light` for dimmers.
  - The layer for floor plans is gone. The overlay of a device has its controls.
  - The import of UniFi clients takes `kasaType` instead of `isKasaDevice`, and writes a `Device`.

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

- [`a606578`](https://github.com/beverts312/backstage-v2/commit/a6065780084f058f0f21f2789e96f1da28d41bce) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: Ring doorbells and cameras are now devices of the smart home plugin. `smart-home-backend-module-ring`
  connects them. The Ring plugins stay, for the account, events and exports.

  - Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its backend and
    `smart-home-backend-module-ring`. The linked account stays.
  - They are entities of kind `Device` instead of `Resource`, so their refs change. The old ones go away by themselves.
    Put the new ones in their rooms again.
  - `smart-home.camera.read` replaces `ring.event.read`, and `smart-home.camera.view` replaces `ring.media.read`. In the
    policy, `smartHome.admins` and `smartHome.access.camera` replace `ring.readers`, and `ring.admins` only export and
    link the account. To export also takes `smart-home.camera.read`.
  - The last snapshot and live video are in the smart home API, and `smartHome.live.stunServers` replaces
    `ring.live.stunServers`. The snapshot on a floor plan is only shown on request. The Ring API still has the snapshots
    of events, with `at`.
  - The list of devices on `/ring` is on the smart home page.
  - `RingEntityProvider` is now `createRingEntityProvider`, and `isRingDevice` and `getRingDeviceId` are for a `Device`.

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

- Updated dependencies [[`4774b53`](https://github.com/beverts312/backstage-v2/commit/4774b53b414d57a6c4b771b81addeb77ecb24d74), [`957bc0e`](https://github.com/beverts312/backstage-v2/commit/957bc0ed88b7ccf9791e4d557d3ebb56f2a9d69d), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2)]:
  - @beverts312/backstage-plugin-places-common@0.4.0
  - @beverts312/backstage-plugin-places-react@0.4.0

## 0.3.0

### Minor Changes

- [`abb0e7a`](https://github.com/beverts312/backstage-v2/commit/abb0e7a596aef6acf5c7eabef6acc7effdd02a72) Thanks [@beverts312](https://github.com/beverts312)! - The floor plan has a full screen mode, with its list and the switches for the floor, layer and view.

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-places-common@0.3.0
  - @beverts312/backstage-plugin-places-react@0.3.0

## 0.2.0

### Minor Changes

- [#487](https://github.com/beverts312/backstage-v2/pull/487) [`b9c2c05`](https://github.com/beverts312/backstage-v2/commit/b9c2c05280d010e846c2a5435637ecc5c37dd66d) Thanks [@beverts312](https://github.com/beverts312)! - Edit where things are on a floor plan: **Edit** puts them on the plan, moves, resizes and
  turns them, and sets their height, with undo and one **Save** for all floors. It needs
  `places.layout.write`.

- [#474](https://github.com/beverts312/backstage-v2/pull/474) [`bad1cd7`](https://github.com/beverts312/backstage-v2/commit/bad1cd7e4da003007fc9ea7eed17504e49859167) Thanks [@beverts312](https://github.com/beverts312)! - Hide the list beside a floor plan with a button, which gives the plan its space.

- [#485](https://github.com/beverts312/backstage-v2/pull/485) [`6faf56e`](https://github.com/beverts312/backstage-v2/commit/6faf56e94840760c87c19c70c60c4fe98ff50d2c) Thanks [@beverts312](https://github.com/beverts312)! - Keep where places and things are, and how big they are, in the database of the places
  backend instead of in entity YAML. **Import** on a building's floor plan copies what is in
  YAML, for those with the new permission `places.layout.write`. Measurements in YAML are
  deprecated, and only used for places without a layout in the database.

  The places backend now needs a database. `PlacesApi` has `getLayouts` and `saveLayouts`,
  so an implementation of your own needs them too.

- [#486](https://github.com/beverts312/backstage-v2/pull/486) [`cd5ac21`](https://github.com/beverts312/backstage-v2/commit/cd5ac216635bccbaad66bef2a66aa0b0a327a1dc) Thanks [@beverts312](https://github.com/beverts312)! - Keep every version of the layout of a building. **History** on its floor plan shows earlier
  ones on the plan and restores them, and exports a layout to a file or imports one.
  `PlacesApi` has `getLayoutHistory`, `getLayoutsAt` and `restoreLayouts`, so an implementation
  of your own needs them too.

- [#477](https://github.com/beverts312/backstage-v2/pull/477) [`c0f0a77`](https://github.com/beverts312/backstage-v2/commit/c0f0a77fcea0ec5bf27182e842d08e392765ead8) Thanks [@beverts312](https://github.com/beverts312)! - Say in which room something is from its page, such as a Nest thermostat or a light. The new
  `places-backend` changes the `contents` of the room in the catalog repo. It takes the new
  permission `places.placement.write`.

- [`7748f39`](https://github.com/beverts312/backstage-v2/commit/7748f39d6b8250438dcaf97ae725d09ead72448f) Thanks [@beverts312](https://github.com/beverts312)! - Make the plan on the Floor plan tab taller in 2D and 3D, by the height of the window.

### Patch Changes

- [`dfa15f7`](https://github.com/beverts312/backstage-v2/commit/dfa15f7a553b1ff57e5caf232dda071d7a18a9e9) Thanks [@beverts312](https://github.com/beverts312)! - Document how to open places on their floor plan instead of the overview.
- Updated dependencies [[`b9c2c05`](https://github.com/beverts312/backstage-v2/commit/b9c2c05280d010e846c2a5435637ecc5c37dd66d), [`6faf56e`](https://github.com/beverts312/backstage-v2/commit/6faf56e94840760c87c19c70c60c4fe98ff50d2c), [`cd5ac21`](https://github.com/beverts312/backstage-v2/commit/cd5ac216635bccbaad66bef2a66aa0b0a327a1dc), [`c0f0a77`](https://github.com/beverts312/backstage-v2/commit/c0f0a77fcea0ec5bf27182e842d08e392765ead8)]:
  - @beverts312/backstage-plugin-places-common@0.2.0
  - @beverts312/backstage-plugin-places-react@0.2.0

## 0.1.0

### Minor Changes

- [#452](https://github.com/beverts312/backstage-v2/pull/452) [`eec3c3c`](https://github.com/beverts312/backstage-v2/commit/eec3c3cc2e598c33846bb95e12db37506e97d6a2) Thanks [@beverts312](https://github.com/beverts312)! - Show plan layers in 3D too: colors on the floors of rooms and on items, values that face the viewer, and the legend. An update leaves the camera where it is.

- [#408](https://github.com/beverts312/backstage-v2/pull/408) [`1a7b635`](https://github.com/beverts312/backstage-v2/commit/1a7b6350ad13672428b7b9c5fb0781ec26d92fbd) Thanks [@beverts312](https://github.com/beverts312)! - Show floors, whole buildings and rooms in 3D, if they have heights. 3D comes first where there are, with a switch to 2D that is remembered. It is only downloaded when it is shown, and 2D is still there without WebGL.

- [#220](https://github.com/beverts312/backstage-v2/pull/220) [`507c272`](https://github.com/beverts312/backstage-v2/commit/507c272356d64d6bd8af5c87739a3bc397e9d294) Thanks [@beverts312](https://github.com/beverts312)! - Add a card and a **Floor plan** tab to the entity pages of buildings and rooms.

- [#219](https://github.com/beverts312/backstage-v2/pull/219) [`30b31ad`](https://github.com/beverts312/backstage-v2/commit/30b31ad89285674665ae18cab8771cf41f195295) Thanks [@beverts312](https://github.com/beverts312)! - Add `FloorPlan`, which draws a floor or room to scale with what is in it, and
  `FloorPlanList`, which has the same as a list.

- [#382](https://github.com/beverts312/backstage-v2/pull/382) [`5440b78`](https://github.com/beverts312/backstage-v2/commit/5440b785d14453d23b68a05a5ee69dab0c9376ac) Thanks [@beverts312](https://github.com/beverts312)! - A plan layer can have a `permission`, without which it isn't in the switch. Its items have the `annotations` of their entities, and its scale can say what its `middle` is.

- [#223](https://github.com/beverts312/backstage-v2/pull/223) [`65b41bc`](https://github.com/beverts312/backstage-v2/commit/65b41bce8d61fb378f036a1da37bacef883d2b09) Thanks [@beverts312](https://github.com/beverts312)! - Add a **Located in** card to everything that is in a building or room, which
  points it out on the floor plan. `FloorPlan` has a new `highlighted` prop.

- [#344](https://github.com/beverts312/backstage-v2/pull/344) [`6d3682c`](https://github.com/beverts312/backstage-v2/commit/6d3682ce08b079b6e24d16aefc41fdc8f7d992a3) Thanks [@beverts312](https://github.com/beverts312)! - Add outdoor places, such as a front or back yard: a `Place` with
  `spec.type: outdoor` and a building as its parent. They work as rooms do, without
  walls, and show under **Outdoors** beside the floors of the building. The UniFi
  client import can put clients in one, and names its building.

  `PlaceSpec` in `places-common` now includes `OutdoorSpec`, so code that takes
  anything but a building for a room has to check for it.

- [#339](https://github.com/beverts312/backstage-v2/pull/339) [`ba54aa7`](https://github.com/beverts312/backstage-v2/commit/ba54aa763fac517056fe721704ad9381b3e63161) Thanks [@beverts312](https://github.com/beverts312)! - Add `places-react`, with `PlanLayerBlueprint`, so that other plugins can show
  live data on floor plans. With any layer installed, the Floor plan tab has a
  switch for them, and `?layer=<id>` in the URL opens one. `FloorPlan` and
  `FloorPlanList` take the data as `layer`.

- [#341](https://github.com/beverts312/backstage-v2/pull/341) [`6cd004b`](https://github.com/beverts312/backstage-v2/commit/6cd004b0c3d448100c7bc8438d3404849dbe72fd) Thanks [@beverts312](https://github.com/beverts312)! - Selecting a room on the floor plan of a building now opens a panel with
  everything in it, instead of leaving for the page of the room, which the panel
  links to. `?room=<name>` in the URL opens it. Other plugins can add sections to it
  with `RoomSectionBlueprint`.

- [#343](https://github.com/beverts312/backstage-v2/pull/343) [`b6c2f2a`](https://github.com/beverts312/backstage-v2/commit/b6c2f2a95e55dd308b01bed68ea32abb25c36b1b) Thanks [@beverts312](https://github.com/beverts312)! - Rooms without an outline now show as tiles on the Floor plan tab, below the plan,
  or in place of it if no room is measured. Tiles have the same layers and open the
  same panel as rooms on the plan. `RoomTiles` is exported for use elsewhere.

### Patch Changes

- [#223](https://github.com/beverts312/backstage-v2/pull/223) [`65b41bc`](https://github.com/beverts312/backstage-v2/commit/65b41bce8d61fb378f036a1da37bacef883d2b09) Thanks [@beverts312](https://github.com/beverts312)! - Add a guide to adding your first building.

- [#466](https://github.com/beverts312/backstage-v2/pull/466) [`966afb7`](https://github.com/beverts312/backstage-v2/commit/966afb7b1d4d763d19f661184f7e3edb5190bb16) Thanks [@beverts312](https://github.com/beverts312)! - Give outlets and dimmers an icon on floor plans.

- [#456](https://github.com/beverts312/backstage-v2/pull/456) [`bb0f7b9`](https://github.com/beverts312/backstage-v2/commit/bb0f7b9085176166b588f0c83ae88b06514a60a8) Thanks [@beverts312](https://github.com/beverts312)! - Add a guide from a vendor's API to a reading on the floor plan, and say who may see readings and how to put a sensor in a room.
- Updated dependencies [[`80cf4a3`](https://github.com/beverts312/backstage-v2/commit/80cf4a36e278dedc9415c2d8aa6016cf1460fce9), [`8261e4c`](https://github.com/beverts312/backstage-v2/commit/8261e4cb99a3f17342692fb4c6bca7bab4aaaacf), [`5440b78`](https://github.com/beverts312/backstage-v2/commit/5440b785d14453d23b68a05a5ee69dab0c9376ac), [`6d3682c`](https://github.com/beverts312/backstage-v2/commit/6d3682ce08b079b6e24d16aefc41fdc8f7d992a3), [`ba54aa7`](https://github.com/beverts312/backstage-v2/commit/ba54aa763fac517056fe721704ad9381b3e63161), [`6cd004b`](https://github.com/beverts312/backstage-v2/commit/6cd004b0c3d448100c7bc8438d3404849dbe72fd)]:
  - @beverts312/backstage-plugin-places-common@0.1.0
  - @beverts312/backstage-plugin-places-react@0.1.0
