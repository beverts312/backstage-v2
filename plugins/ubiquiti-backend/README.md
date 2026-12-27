# ubiquiti-backend

The backend of the Ubiquiti UniFi plugin. It lets users see the live status of
the sites on the consoles in the app config.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-ubiquiti-backend'));
```

[ubiquiti-node](../ubiquiti-node/README.md#connecting-a-console) explains how to
connect a console. Without one, the plugin does nothing.

## Permissions

`ubiquiti.device.read` is to see the live status of devices, with their IP
addresses and firmware versions. It is a basic permission.

**Your permission policy decides who has it.** Backstage's default policy
allows everything to everyone who is signed in. In this repository, only members
of these groups do:

```yaml
ubiquiti:
  readers:
    - group:default/family
  admins:
    - group:default/home
```

The names and models of devices are in the catalog, so whoever can see the
catalog can see those.

## API

| Method and path                                | Permission             | Does                                   |
| ---------------------------------------------- | ---------------------- | -------------------------------------- |
| `GET /consoles/{console}/sites/{site}/devices` | `ubiquiti.device.read` | The devices of a site and their status |

An unknown console or site gives a 404. A console that is offline or refuses the
API key gives a 503, and the log has the reason.

The spec is in `src/schema/openapi.yaml`. After changing it, run `yarn generate`
to update the server types here and the client in
`@beverts312/backstage-plugin-ubiquiti-common`.
