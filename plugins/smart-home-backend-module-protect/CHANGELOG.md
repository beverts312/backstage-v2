# @beverts312/backstage-plugin-smart-home-backend-module-protect

## 0.1.1

### Patch Changes

- [`c950470`](https://github.com/beverts312/backstage-v2/commit/c9504702f795e90e6ed6e0441ef4bf79d3e879df) Thanks [@beverts312](https://github.com/beverts312)! - A device says when someone last opened or moved it, in `diagnostics.tamperedAt`. That is a warning, and under **Needs attention**, for 24 hours, as UniFi Protect keeps the time of it.
- Updated dependencies [[`c950470`](https://github.com/beverts312/backstage-v2/commit/c9504702f795e90e6ed6e0441ef4bf79d3e879df)]:
  - @beverts312/backstage-plugin-smart-home-common@0.3.0
  - @beverts312/backstage-plugin-smart-home-node@0.3.0
  - @beverts312/backstage-plugin-protect-node@0.1.1

## 0.1.0

### Minor Changes

- [`666218d`](https://github.com/beverts312/backstage-v2/commit/666218d35262c9e0b4b8d4e2f6c17666dee6e00b) Thanks [@beverts312](https://github.com/beverts312)! - Add a service for backend plugins that read UniFi Protect: the sensors, cameras and floodlights of a console with their live state, and snapshots of cameras. `FakeProtectConsole`, in `testUtils`, is a console for tests and local development. `catalog-backend-module-protect` adds the devices to the catalog. `smart-home-backend-module-protect` adds their live state and readings to the smart home plugin.

### Patch Changes

- Updated dependencies [[`b1ff8fb`](https://github.com/beverts312/backstage-v2/commit/b1ff8fb3fa1bbeffbd551729b18fda54587e8b44), [`666218d`](https://github.com/beverts312/backstage-v2/commit/666218d35262c9e0b4b8d4e2f6c17666dee6e00b), [`6c3f0db`](https://github.com/beverts312/backstage-v2/commit/6c3f0db613d361774e81db43d214663c6d5c8161), [`a4814d8`](https://github.com/beverts312/backstage-v2/commit/a4814d883b94e9d5fcc49adc2b24836f472e8746), [`c02644a`](https://github.com/beverts312/backstage-v2/commit/c02644af401e7ad3bc370e717142f13680305adc)]:
  - @beverts312/backstage-plugin-smart-home-node@0.2.0
  - @beverts312/backstage-plugin-protect-node@0.1.0
  - @beverts312/backstage-plugin-smart-home-common@0.2.0
