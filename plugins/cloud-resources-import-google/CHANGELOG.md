# @beverts312/backstage-plugin-cloud-resources-import-google

## 0.3.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-cloud-resources-import@0.3.1

## 0.3.0

### Patch Changes

- Updated dependencies [[`24bc6bf`](https://github.com/beverts312/backstage-v2/commit/24bc6bfe570d4a5ecd2cc5592547fff026b15418)]:
  - @beverts312/backstage-plugin-cloud-resources-import@0.3.0

## 0.2.0

### Minor Changes

- [`306936f`](https://github.com/beverts312/backstage-v2/commit/306936ffb1166ea816b4d14488df51522728e0b5) Thanks [@beverts312](https://github.com/beverts312)! - Add `cloud-resources-import-google`, the Google Cloud provider for the importer. It discovers organizations, folders, projects and their resources with Cloud Asset Inventory, using Application Default Credentials.

- [#268](https://github.com/beverts312/backstage-v2/pull/268) [`1d5c438`](https://github.com/beverts312/backstage-v2/commit/1d5c438d9f1bfae7f3f031d0d9698703443a5390) Thanks [@beverts312](https://github.com/beverts312)! - Import gateways, firewalls, private endpoints, API gateways, streams, container services, warehouses and file systems.

  - AWS and Google import all eight types, and Cloudflare imports the custom WAF rules of each zone as `firewall`. AWS also imports ECS clusters as `cluster`. FSx and Apigee are off unless a source sets `includeFsx` or `includeApigee`.
  - Firewall rules are written in a fixed order, so the order an API returns them in never changes a file.
  - An AWS role of your own needs the new actions in `READ_ONLY_POLICY`, and a Cloudflare token needs Zone WAF Read.

### Patch Changes

- Updated dependencies [[`bab9933`](https://github.com/beverts312/backstage-v2/commit/bab9933c065d03fb4fe30156607c0b1664631a87), [`c97912e`](https://github.com/beverts312/backstage-v2/commit/c97912e87e210fbfe0ec66373034c1395231f448), [`4cf2bfd`](https://github.com/beverts312/backstage-v2/commit/4cf2bfd252d7203e6b5437795f08f780e94246ea), [`778b071`](https://github.com/beverts312/backstage-v2/commit/778b07123c871f1bb21344b2fd5ba62fd896b8a9), [`58ccfc4`](https://github.com/beverts312/backstage-v2/commit/58ccfc4c229b0280152a4ddde8f99e3b8d56cf69), [`1d5c438`](https://github.com/beverts312/backstage-v2/commit/1d5c438d9f1bfae7f3f031d0d9698703443a5390), [`ec762b2`](https://github.com/beverts312/backstage-v2/commit/ec762b21379983b141a1dd89c2fe5df97b65b65c)]:
  - @beverts312/backstage-plugin-cloud-resources-import@0.2.0
