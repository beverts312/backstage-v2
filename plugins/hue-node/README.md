# hue-node

A node library for backend plugins that use Philips Hue lights. It gives a
plugin a service, `hueServiceRef`, for the bridges in the app config. All
plugins share one connection to each bridge, over the local network. To see and control them in
Backstage, install
[smart-home-backend-module-hue](../smart-home-backend-module-hue/README.md), which uses this.

## Using it

```ts
import { hueServiceRef } from '@beverts312/backstage-plugin-hue-node';

env.registerInit({
  deps: { hue: hueServiceRef },
  async init({ hue }) {
    const resources = await hue.listResources('home');
    const lamp = resources.find(({ name }) => name === 'Desk lamp')!;
    await hue.setState(lamp, { brightness: 40, color: '#ff8800' });
    await hue.getState(lamp); // { on: true, brightness: 40, color: …, reachable: true }
    hue.subscribe(event => {
      // The state, the resources or the connection changed.
    });
  },
});
```

**The service does not check permissions.** A plugin that lets users change
lights has to do that itself.

- A smart plug has the type `plug`, unless it can be dimmed. Then it is a `light`.
- Rooms and zones are changed with a single command. Their state has no color
  or temperature, as each light can have its own.
- Temperatures and colors a light cannot show become the closest one it can.
- State comes from the bridge's events, so reading it is cheap and changes made
  in the Hue app show too.
- Commands are sent in order, at most 10 a second, and one a second to rooms
  and zones, as Signify asks. A waiting change is merged with a later one for
  the same target, so a slider can send every value.

| Error                     | When                                                        |
| ------------------------- | ----------------------------------------------------------- |
| `ServiceUnavailableError` | the bridge is offline, or refuses the application key       |
| `NotFoundError`           | there is no such bridge or resource                         |
| `InputError`              | the change is not valid, or not something the light can do  |
| `HueCommandError`         | the bridge reports a problem, such as a light without power |

## Connecting a bridge

```yaml
hue:
  bridges:
    - name: home # used in entity names
      host: ${HUE_BRIDGE_HOST} # IP address or host name
      bridgeId: ${HUE_BRIDGE_ID}
      certificate:
        $file: ./hue-bridge.pem
      applicationKey: ${HUE_APPLICATION_KEY}
```

Without `hue.bridges`, the plugin does nothing. A bad config stops the backend
from starting. Give the bridge a fixed address in your router, as nothing looks
it up again when it changes.

The backend has to be on the bridge's network. Run these commands there too.

1. Find the bridge's IP address in the Hue app's settings, then save its
   certificate and see which bridge it is for:

   ```sh
   HUE_BRIDGE_HOST=192.0.2.10
   openssl s_client -connect $HUE_BRIDGE_HOST:443 </dev/null 2>/dev/null \
     | openssl x509 > hue-bridge.pem
   openssl x509 -in hue-bridge.pem -noout -subject
   ```

   The `CN` in the subject is the bridge ID. **Check that it is the ID the Hue
   app shows**: from here on, this certificate is what proves you are talking
   to your bridge.

2. Press the button on the bridge, and within 30 seconds make a key:

   ```sh
   HUE_BRIDGE_ID=<the CN>
   curl --cacert hue-bridge.pem \
     --connect-to $HUE_BRIDGE_ID:443:$HUE_BRIDGE_HOST:443 \
     -d '{"devicetype":"backstage#home"}' https://$HUE_BRIDGE_ID/api
   ```

   The `username` in the answer is the application key. Anyone who has it and
   can reach the bridge can control the lights, so keep it secret.

`certificate` can also be the CA that issued the bridge's certificate. If the
bridge gets another certificate, or it expires, the bridge shows as offline with
the reason until you update the config. Verification cannot be turned off.

### With Docker

With [`deploy/docker-compose.prod.yml`](../../deploy/docker-compose.prod.yml),
put the config and the certificate in `deploy/local/`, which git ignores:

```yaml
# deploy/local/app-config.local.yaml
hue:
  bridges:
    - name: home
      host: 192.0.2.10
      bridgeId: <the CN>
      certificate:
        $file: ./hue-bridge.pem
      applicationKey: ${HUE_APPLICATION_KEY}
```

```sh
# deploy/.env
BACKSTAGE_EXTRA_ARGS=--config local/app-config.local.yaml
HUE_APPLICATION_KEY=<the key>
```

This has been used with a real bridge, from Docker on a Mac. The
[decision record](docs/real-bridge.md) has what was decided and checked.

Run a single backend instance. Each one keeps its own connection and its own
rate limit.

## Without a bridge

`FakeHueBridge` behaves like a bridge, for tests and local development. It has
a color light, a white light, a plug, a light without power, a switch, a room
and a zone, whose IDs are in `FAKE_HUE`.

```ts
import {
  FAKE_HUE,
  FakeHueBridge,
} from '@beverts312/backstage-plugin-hue-node/testUtils';

const fake = new FakeHueBridge({ eventIntervalMs: 20 });
const server = await fake.listen(); // use server.url as `host`
fake.changeLight(FAKE_HUE.colorLight, { on: { on: false } }); // a wall switch
fake.dropEventStreams(); // a lost connection
await server.close();
```

A bridge over `http://` is only allowed on `localhost`, and needs no
`certificate`. [`packages/dev-backend`](../../packages/dev-backend/README.md)
runs one.
