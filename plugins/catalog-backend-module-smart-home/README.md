# catalog-backend-module-smart-home

Adds the `Device` kind to the Backstage catalog, for smart home devices of any vendor.
[smart-home-common](../smart-home-common/README.md#the-device-kind) says what is in one.

## Install

```sh
yarn --cwd packages/backend add @beverts312/backstage-plugin-catalog-backend-module-smart-home
```

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-smart-home'),
);
```

Devices come from the catalog module of their vendor. To write some yourself, allow the kind
for their location:

```yaml
catalog:
  locations:
    - type: file
      target: ../../devices.yaml
      rules:
        - allow: [Device]
```

## What it does

- **Checks each device.** One that isn't valid is left out, and the error names each field that
  is wrong.
- **Adds relations**, each on both ends:

  | Field            | Relation                     |
  | ---------------- | ---------------------------- |
  | `spec.owner`     | `ownedBy` / `ownerOf`        |
  | `spec.system`    | `partOf` / `hasPart`         |
  | `spec.dependsOn` | `dependsOn` / `dependencyOf` |

To put a device in a room, name it in the `contents` of the
[place](../catalog-backend-module-places/README.md), as `device:<name>`, or give it the annotation
`places.beverts312.io/located-in`.
