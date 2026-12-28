# temporal-node

A node library for backend plugins that use [Temporal](https://temporal.io).
It gives a plugin a service, `temporalClientServiceRef`, with clients for the
clusters in the app config.

It works with self-hosted clusters, over plaintext or mTLS. Temporal Cloud and
clusters that need an `authorization` header are not supported yet.

## Using it

```ts
import { temporalClientServiceRef } from '@beverts312/backstage-plugin-temporal-node';

env.registerInit({
  deps: { temporal: temporalClientServiceRef },
  async init({ temporal }) {
    // Later, for example in a route:
    const client = await temporal.getClient('default');
    const handle = await client.workflow.start('helloWorldWorkflow', {
      taskQueue: 'backstage',
      workflowId: 'hello',
      args: [{ name: 'Backstage' }],
    });
    const url = temporal.getUiUrl(
      'default',
      handle.workflowId,
      handle.firstExecutionRunId,
    );
  },
});
```

`getClient` returns a `Client` from
[`@temporalio/client`](https://typescript.temporal.io/api/namespaces/client).
The first call for a cluster connects to it, and later calls share that
connection. It is closed when the backend stops, so don't close it yourself.

Call `getClient` when you need a client, not in `init`. A mistake in the config
or a cluster that is down then fails that call, and doesn't stop the backend
from starting. After a failed connection, the next call tries again.

`listNamespaces` and `getNamespace` describe the namespaces that a plugin can
use. A cluster that is down shows as an `error` in the result, and doesn't fail
the call. `getScheduleUiUrl` links to a schedule.

The service doesn't limit what a plugin does in a configured namespace. A
plugin that starts workflows for users has to check what they may start.

## Configuration

For a cluster on your machine, such as the one in
[temporal](../../temporal/README.md):

```yaml
temporal:
  connections:
    - name: local
      address: localhost:7233
      namespaces: [default]
      uiBaseUrl: http://localhost:8233 # optional, for links to workflows
```

For production clusters with mTLS:

```yaml
temporal:
  defaultConnection: main
  connections:
    - name: main
      address: temporal.example.com:7233
      uiBaseUrl: https://temporal-ui.example.com
      tls:
        ca: { $file: /secrets/temporal/ca.pem }
        cert: { $file: /secrets/temporal/client.pem }
        key: { $file: /secrets/temporal/client.key }
        serverName: temporal-frontend # optional, if it isn't the host above
    - name: payments
      address: temporal.payments.example.com:7233
      namespaces: [payments]
      tls:
        ca: { $env: PAYMENTS_TEMPORAL_CA }
        cert: { $env: PAYMENTS_TEMPORAL_CERT }
        key: { $env: PAYMENTS_TEMPORAL_KEY }
```

- **`namespaces`**: a namespace uses the connection that lists it. Only the
  default connection can leave the list out, and then gets every namespace that
  no other connection lists. Any other namespace is refused, as is Temporal's own
  `temporal-system` unless a connection lists it.
- **`defaultConnection`**: not needed with a single connection.
- **`tls`**: `ca`, `cert` and `key` are PEM text, not paths. Use `$file` for
  mounted files. `tls: {}` uses TLS with the system's certificate authorities.
  Restart the backend after replacing a certificate.

## Security

- **Every plugin with this service can do anything in the configured namespaces**,
  as the backend and not as a user. Check what a user may do before you call
  Temporal, as [temporal-backend](../temporal-backend/README.md#security) and
  [scaffolder-backend-module-temporal](../scaffolder-backend-module-temporal/README.md#security)
  do.
- **List `namespaces`**, also on the default connection. Without the list, it gives
  access to every namespace of the cluster.
- **Use mTLS** for a cluster on another machine. Without `tls`, everything goes over
  the network as plain text, and Temporal lets in whoever can reach it. Limit in the
  cluster what the certificate may do, too.
- **Keep keys out of the config files**, with `$file` or `$env`. `tls.key` is marked
  as secret, so it is hidden in logs and never reaches the browser.
