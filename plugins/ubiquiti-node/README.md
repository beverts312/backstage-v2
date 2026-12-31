# ubiquiti-node

A node library for backend plugins that read Ubiquiti UniFi networks. It gives
a plugin a service, `ubiquitiServiceRef`, for the consoles in the app config. It
uses the console's local API, and only ever reads from it.

## Using it

```ts
import { ubiquitiServiceRef } from '@beverts312/backstage-plugin-ubiquiti-node';

env.registerInit({
  deps: { ubiquiti: ubiquitiServiceRef },
  async init({ ubiquiti }) {
    for (const site of await ubiquiti.listSites('home')) {
      await ubiquiti.listDevices(site); // routers, switches and access points
      await ubiquiti.listClients(site); // what is connected now
    }
  },
});
```

**The service does not check permissions.** The list of clients shows who is
home and what they own, so a plugin that shows it has to check that itself.

- Answers are shared by all plugins for 10 seconds, so asking often is cheap.
- A list is complete or the method throws. It never gives part of one.
- A client's `uplinkDeviceId` is the `id` of the device it is connected to. VPN
  and Teleport clients have neither that nor a MAC address.
- A device that is not a router, switch or access point is left out and logged.

| Error                     | When                                                |
| ------------------------- | --------------------------------------------------- |
| `ServiceUnavailableError` | the console is offline, or refuses the API key      |
| `NotFoundError`           | there is no such console in config, or no such site |

## Other UniFi applications

A console can run more than UniFi Network. `UbiquitiConsoleConnection` reads the
API of any of them, with the same check of the certificate, timeouts, retries
and errors:

```ts
import {
  readUbiquitiConsoleConfig,
  UbiquitiConsoleConnection,
} from '@beverts312/backstage-plugin-ubiquiti-node';

const settings = readUbiquitiConsoleConfig(config, 'home'); // by its name in config
if (!settings) throw new Error('No such console');
const connection = new UbiquitiConsoleConnection(settings);

const api = '/proxy/protect/integration/v1';
await connection.getJson(`${api}/cameras`);
await connection.getBinary(`${api}/cameras/${id}/snapshot`, {
  accept: 'image/jpeg',
  maxBytes: 10_000_000,
});
const socket = await connection.openWebSocket(`${api}/subscribe/devices`, {
  onMessage: text => {},
  onClose: () => {}, // it was lost: this doesn't reconnect by itself
});
```

`settings` has the API key, so never log it. If the application needs a key of
its own, give it to `readUbiquitiConsoleConfig` as `apiKey`. Call `close` when
done, which also closes the WebSockets.

## Connecting a console

```yaml
ubiquiti:
  consoles:
    - name: home # used in entity names
      host: ${UNIFI_HOST} # IP address or host name
      certificate:
        $file: ./unifi.pem
      apiKey: ${UNIFI_API_KEY}
```

Without `ubiquiti.consoles`, the plugin does nothing. A bad config stops the
backend from starting, but a console that is offline does not. It needs UniFi
Network 9.1 or later, and logs an error if it is older.

The backend has to be able to reach the console over the network. Run this
command there too.

1. In UniFi, add an admin who can only view, and sign in as them. Then make an
   API key in the Network application's settings, under Control Plane →
   Integrations. A key can do what its admin can, so this one can't change
   anything. Anyone who has it can still see the whole network, so keep it
   secret.

2. Save the console's certificate:

   ```sh
   UNIFI_HOST=192.0.2.1
   openssl s_client -connect $UNIFI_HOST:443 </dev/null 2>/dev/null \
     | openssl x509 > unifi.pem
   openssl x509 -in unifi.pem -noout -fingerprint -sha256
   ```

   **Check that the fingerprint is the one your browser shows** when you open
   the console on your own network: from here on, this certificate is what
   proves you are talking to your console.

`certificate` can also be the CA that issued the console's certificate, which
then has to be for `host`. Leave it out if the console has a certificate that
Node.js already trusts, such as one from Let's Encrypt. If the certificate
changes, the console shows as unavailable with the reason until you update the
config. Verification cannot be turned off.

## Entities associated with a site

`readUbiquitiAssociations` reads the associations files in the repo at
`ubiquiti.catalogRepo`. See
[catalog-backend-module-ubiquiti](../catalog-backend-module-ubiquiti/README.md#associating-other-entities-with-a-site)
for what they are.

## Without a console

`FakeUnifiConsole` behaves like a console, for tests and local development. It
has two sites, with the IDs of everything in `FAKE_UNIFI`:

- **Home** (`default`): a router, a switch, two access points, of which one is
  offline, and five clients. Two are wired, two are wireless, of which one has a
  randomized MAC address, and one is on VPN.
- **Cabin** (`cabin01`): a router, and no clients.

```ts
import {
  FAKE_UNIFI,
  FakeUnifiConsole,
} from '@beverts312/backstage-plugin-ubiquiti-node/testUtils';

const fake = new FakeUnifiConsole();
const server = await fake.listen(); // use server.url as `host`
fake.renameSite(FAKE_UNIFI.home, 'House');
fake.disconnectClient(FAKE_UNIFI.phone);
await server.close(); // the console is offline
```

The API key is `FAKE_UNIFI.apiKey`. A console over `http://` is only allowed on
`localhost`. [`packages/dev-backend`](../../packages/dev-backend/README.md) runs
one.

> This follows Ubiquiti's API specs for Network 9.1 to 11.1, and has not been
> tried with a real console yet. That is
> [#194](https://github.com/beverts312/backstage-v2/issues/194).
