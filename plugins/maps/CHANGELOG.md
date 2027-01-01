# @beverts312/backstage-plugin-maps

## 0.1.0

### Minor Changes

- [`291f662`](https://github.com/beverts312/backstage-v2/commit/291f662e0311d280552f88e5256db8f252d3ea1f) Thanks [@beverts312](https://github.com/beverts312)! - Add a backend that finds where buildings and contacts are with Google's Geocoding API, and caches it for less than 30 days.

- [`5d03940`](https://github.com/beverts312/backstage-v2/commit/5d039405af026adedb863eaf145e8560d40495a1) Thanks [@beverts312](https://github.com/beverts312)! - Show a map from Google on the pages of buildings, and of contacts if `maps.contacts.enabled` is on.

- [`bb8a049`](https://github.com/beverts312/backstage-v2/commit/bb8a0492285b026f84df6f542c4ca86b384b5e43) Thanks [@beverts312](https://github.com/beverts312)! - Add the maps plugin, with the configuration for Google Maps: its keys, and whether to show contacts. It doesn't show any maps yet.

- [`7b8145d`](https://github.com/beverts312/backstage-v2/commit/7b8145d1d49921cb29775f9541d72cd706cfb886) Thanks [@beverts312](https://github.com/beverts312)! - Add a page with every building and contact on one map and in a list. It is off by default. Google's script runs in a sandboxed frame, so the app's content security policy doesn't have to allow it.

### Patch Changes

- [`48fc581`](https://github.com/beverts312/backstage-v2/commit/48fc581f5ca3be876ad2ff7672c41f67f9b075b3) Thanks [@beverts312](https://github.com/beverts312)! - Add `maps.geocoding.apiUrl`, for a fake geocoder, and explain how to get a first map and fix a wrong match.
- Updated dependencies [[`291f662`](https://github.com/beverts312/backstage-v2/commit/291f662e0311d280552f88e5256db8f252d3ea1f)]:
  - @beverts312/backstage-plugin-maps-common@0.1.0
