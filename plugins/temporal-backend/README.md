# temporal-backend

The backend of the Temporal plugin. It lets users browse the self-hosted
[Temporal](https://temporal.io) clusters in the app config.

So far it has namespaces. Workflow runs, schedules and the pages to browse them
are planned in [#138](https://github.com/beverts312/backstage-v2/issues/138).

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-temporal-backend'));
```

[temporal-node](../temporal-node/README.md#configuration) explains how to
connect a cluster. Only the namespaces that are configured there can be
browsed. Without a cluster, the plugin does nothing.

## Permissions

These are basic permissions, so they are for every configured namespace:

| Permission                       | Allows                                                                        |
| -------------------------------- | ----------------------------------------------------------------------------- |
| `temporal.namespace.read`        | see namespaces                                                                |
| `temporal.workflow.read`         | see workflow runs, without inputs and results. Not used yet                   |
| `temporal.workflow.payload.read` | see inputs, results, custom memo and the arguments of schedules. Not used yet |
| `temporal.schedule.read`         | see schedules. Not used yet                                                   |
| `temporal.schedule.control`      | pause, unpause and trigger schedules. Not used yet                            |

**Your permission policy decides who has them.** Backstage's default policy
allows everything to everyone who is signed in, and self-hosted Temporal often
has no sign-in of its own. In this repository, nobody has access until they are
listed. Admins have every permission, and readers have the three to read
without payloads:

```yaml
temporal:
  readers:
    - group:default/engineering
  admins:
    - group:default/platform
```

What templates may do is separate. That is in
[`temporal.scaffolder.allow`](../scaffolder-backend-module-temporal/README.md).

## API

| Method and path               | Permission                | Does                                         |
| ----------------------------- | ------------------------- | -------------------------------------------- |
| `GET /namespaces`             | `temporal.namespace.read` | Every cluster, and the configured namespaces |
| `GET /namespaces/{namespace}` | `temporal.namespace.read` | One namespace                                |

A cluster that is down doesn't fail the list. It has an `error`, as do its
namespaces. For one namespace, that is a 503. A namespace that its cluster
doesn't have is a 404, and one that is not configured a 400.

The spec is in `src/schema/openapi.yaml`. After changing it, run `yarn generate`
to update the server types here and the client in
`@beverts312/backstage-plugin-temporal-common`.

## Development

`yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md)
runs this plugin with mock users and the permission policy. Alice is a reader:

```sh
docker compose up temporal # in the root of the repository
curl -H 'Authorization: Bearer mock-user-token:{"sub":"user:default/alice"}' \
  http://localhost:7007/api/temporal/namespaces
```
