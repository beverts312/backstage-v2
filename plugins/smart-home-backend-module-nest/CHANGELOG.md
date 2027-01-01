# @beverts312/backstage-plugin-smart-home-backend-module-nest

## 0.4.2

### Patch Changes

- Updated dependencies [[`c950470`](https://github.com/beverts312/backstage-v2/commit/c9504702f795e90e6ed6e0441ef4bf79d3e879df)]:
  - @beverts312/backstage-plugin-smart-home-common@0.3.0
  - @beverts312/backstage-plugin-nest-node@0.4.2
  - @beverts312/backstage-plugin-smart-home-node@0.3.0

## 0.4.1

### Patch Changes

- Updated dependencies [[`b1ff8fb`](https://github.com/beverts312/backstage-v2/commit/b1ff8fb3fa1bbeffbd551729b18fda54587e8b44), [`6c3f0db`](https://github.com/beverts312/backstage-v2/commit/6c3f0db613d361774e81db43d214663c6d5c8161), [`a4814d8`](https://github.com/beverts312/backstage-v2/commit/a4814d883b94e9d5fcc49adc2b24836f472e8746), [`c02644a`](https://github.com/beverts312/backstage-v2/commit/c02644af401e7ad3bc370e717142f13680305adc)]:
  - @beverts312/backstage-plugin-smart-home-node@0.2.0
  - @beverts312/backstage-plugin-smart-home-common@0.2.0
  - @beverts312/backstage-plugin-nest-node@0.4.1

## 0.4.0

### Minor Changes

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

### Patch Changes

- Updated dependencies [[`3ba073d`](https://github.com/beverts312/backstage-v2/commit/3ba073d76d02d85dd804d557a443205a45c7f955), [`a2aa012`](https://github.com/beverts312/backstage-v2/commit/a2aa012de04e0b6586a467be05e2e08052f613e5), [`4e86a08`](https://github.com/beverts312/backstage-v2/commit/4e86a08fd1a2954d6c2e4eab548c60e5ed4fef27), [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46), [`1e3f1c1`](https://github.com/beverts312/backstage-v2/commit/1e3f1c1687b6fc7794892175e5265150711c7fe5), [`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944), [`8aace7c`](https://github.com/beverts312/backstage-v2/commit/8aace7cf1da2b33256336709dbfe9f1b4b96cc6d), [`5b3c3d0`](https://github.com/beverts312/backstage-v2/commit/5b3c3d06fb6307f08aadb58177370ffc6d61490d), [`a606578`](https://github.com/beverts312/backstage-v2/commit/a6065780084f058f0f21f2789e96f1da28d41bce), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2), [`54c4577`](https://github.com/beverts312/backstage-v2/commit/54c45770b01589a4df17c778958a5f181b0658ba)]:
  - @beverts312/backstage-plugin-smart-home-common@0.1.0
  - @beverts312/backstage-plugin-smart-home-node@0.1.0
  - @beverts312/backstage-plugin-nest-node@0.4.0
