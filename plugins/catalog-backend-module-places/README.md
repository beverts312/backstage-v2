# @beverts312/backstage-plugin-catalog-backend-module-places

Adds the `Place` kind, for buildings, rooms and outdoor places such as yards, to
the Backstage catalog, and lets you put any entity in one. To see them on a floor plan, also install
[the frontend plugin](../places/README.md), which has a guide to adding your
first building.

## Installation

```bash
# From your root directory
yarn --cwd packages/backend add @beverts312/backstage-plugin-catalog-backend-module-places
```

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-places'),
);
```

The catalog only accepts kinds that its rules allow, so allow `Place` where your
places are:

```yaml
# app-config.yaml
catalog:
  locations:
    - type: url
      target: https://github.com/my-org/catalog/blob/main/places/*.yaml
      rules:
        - allow: [Place]
```

> [!WARNING]
> Unless your permission policy says otherwise, everyone who can sign in can see
> every address and layout, including the shape of a yard and where its cameras
> are. Leave out what they shouldn't know. The address is optional, and so is drawing
> a place.

## Adding places

```yaml
apiVersion: places.beverts312.io/v1alpha1
kind: Place
metadata:
  name: example-house
spec:
  type: building
  owner: group:default/home
  floors:
    - id: ground
---
apiVersion: places.beverts312.io/v1alpha1
kind: Place
metadata:
  name: example-house-office
spec:
  type: room
  owner: group:default/home
  parent: example-house
  floor: ground
  contents:
    - ref: resource:default/desk-lamp
```

[places-common](../places-common/README.md#fields) lists every field, and
[the example house](../../packages/dev-backend/examples/places.yaml) uses most
of them.

## Putting things in a place

With [places-backend](../places-backend/README.md), admins can do this on the page of the
entity. In YAML, either list the entity in the place's `spec.contents`, or annotate the entity:

```yaml
metadata:
  annotations:
    places.beverts312.io/located-in: example-house-office
```

Use `contents` for an entity that you can't edit, such as one that is
generated. Doing both is fine.

## Relations

| From                        | Relation              | To                 |
| --------------------------- | --------------------- | ------------------ |
| a room or outdoor place     | `partOf` / `hasPart`  | its building       |
| anything that is in a place | `partOf` / `hasPart`  | the place it is in |
| a place                     | `ownedBy` / `ownerOf` | its owner          |

## Errors

A place with a mistake is reported as a processing error that names each field.
It isn't added to the catalog, or if it is already there, stays as it was. The
same goes for an entity whose annotation isn't a reference to a place. Other
entities aren't affected.

References to entities that don't exist are allowed.

Measurements, such as an `outline` or `position`, are
[ignored](../places/README.md#measurements-that-are-still-in-yaml). The log has one warning for
each place that has some, which names them.

## Development

Run `yarn start` in this package to start a catalog backend with only this
module added.
