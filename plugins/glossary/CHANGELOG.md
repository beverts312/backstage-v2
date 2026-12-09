# @beverts312/backstage-plugin-glossary

## 0.3.0

### Minor Changes

- [#61](https://github.com/beverts312/backstage-v2/pull/61) [`3758f9e`](https://github.com/beverts312/backstage-v2/commit/3758f9ee404ef81f152422c3eb02c939f49f57b6) Thanks [@beverts312](https://github.com/beverts312)! - Add bulk CSV import of glossary terms. Glossary admins can create and update
  terms from a CSV file at `/glossary/import`, with a dry-run preview, through the
  new `POST /terms/import` endpoint. `parseGlossaryCsv` in the common package
  reads and validates the file in the browser and the backend.

### Patch Changes

- Updated dependencies [[`3758f9e`](https://github.com/beverts312/backstage-v2/commit/3758f9ee404ef81f152422c3eb02c939f49f57b6)]:
  - @beverts312/backstage-plugin-glossary-common@0.3.0

## 0.2.1

### Patch Changes

- [#52](https://github.com/beverts312/backstage-v2/pull/52) [`3fc744c`](https://github.com/beverts312/backstage-v2/commit/3fc744c83a2cac7d828a04e4971877702ae58ba8) Thanks [@beverts312](https://github.com/beverts312)! - Update `diff` to v9.
- Updated dependencies []:
  - @beverts312/backstage-plugin-glossary-common@0.2.1

## 0.2.0

### Minor Changes

- [#43](https://github.com/beverts312/backstage-v2/pull/43) [`f4b798c`](https://github.com/beverts312/backstage-v2/commit/f4b798c48cb5a490c01a552ebfc3150ee908ae15) Thanks [@beverts312](https://github.com/beverts312)! - First public release on npm under the `@beverts312` scope (previously the private `@internal/` scope), licensed Apache-2.0.

### Patch Changes

- Updated dependencies [[`f4b798c`](https://github.com/beverts312/backstage-v2/commit/f4b798c48cb5a490c01a552ebfc3150ee908ae15)]:
  - @beverts312/backstage-plugin-glossary-common@0.2.0
