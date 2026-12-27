# govee-node

A node library for backend plugins that use Govee lights. It gives a plugin a
service, `goveeServiceRef`, for the lights of the Govee account in the app
config. All plugins share what is known about them.

It uses Govee's cloud, so a light has to be on Wi-Fi and in the Govee Home app.

## Using it

```ts
import { goveeServiceRef } from '@beverts312/backstage-plugin-govee-node';

env.registerInit({
  deps: { govee: goveeServiceRef },
  async init({ govee }) {
    const lights = await govee.listLights();
    const { deviceId } = lights.find(({ name }) => name === 'TV backlight')!;
    await govee.setState(deviceId, { brightness: 40, color: '#ff8800' });
    await govee.getState(deviceId); // { on: true, brightness: 40, color: …, reachable: true }
    govee.subscribe(event => {
      // The state or the lights turned out to be different.
    });
  },
});
```

**The service does not check permissions.** A plugin that lets users change
lights has to do that itself.

- Only lights are listed. Other devices, groups from the app, and lights that
  Govee's cloud can't control are left out.
- Temperatures a light cannot show become the closest one it can.
- A waiting change is merged with a later one for the same light, so a slider
  can send every value.
- **Govee does not tell about changes made elsewhere**, such as in the app. They
  are noticed when a plugin asks for the state and the last one is too old.
- After a change, `getState` gives what was asked for. Govee itself takes a few
  seconds to know the new state.

| Error                     | When                                                       |
| ------------------------- | ---------------------------------------------------------- |
| `ServiceUnavailableError` | Govee can't be reached, or refuses the API key             |
| `GoveeRateLimitError`     | Govee had too many requests, and says to wait              |
| `NotFoundError`           | there is no such light                                     |
| `InputError`              | the change is not valid, or not something the light can do |
| `GoveeCommandError`       | Govee refuses the change                                   |

## Connecting an account

```yaml
govee:
  apiKey: ${GOVEE_API_KEY}
```

Ask for a key in the Govee Home app: open the settings from your profile, and
choose **Apply for API Key**. Govee sends it by email. **A new key disables the
ones you had**, so update everything that uses them.

**The key can control every device in the account**, not only lights, so keep it
secret. This library only sends commands to lights.

Without `govee.apiKey`, the plugin does nothing. A bad config stops the backend
from starting.

Lights are only controlled through the cloud. The **LAN Control** setting of a
light in the Govee Home app is not used yet
([#227](https://github.com/beverts312/backstage-v2/issues/227)).

### With Docker

With [`deploy/docker-compose.prod.yml`](../../deploy/docker-compose.prod.yml),
put the config in `deploy/local/`, which git ignores:

```yaml
# deploy/local/app-config.local.yaml
govee:
  apiKey: ${GOVEE_API_KEY}
  admins:
    - group:default/home
```

```sh
# deploy/.env
BACKSTAGE_EXTRA_ARGS=--config local/app-config.local.yaml
GOVEE_API_KEY=<the key>
```

If you already have that file, for a Hue bridge for example, add `govee` to it.

## Request limits

Govee limits how often it can be asked. This library stays within that:

- Nothing is requested until a plugin asks for it.
- The list of lights is kept for 5 minutes.
- A state is kept for at least 30 seconds. With more than two lights that is
  longer, about 11 seconds for each light, so that all states together take at
  most 8,000 requests a day. Govee's reference has no limit for a day, but other
  sources say 10,000 for the account.
- A light gets at most 2 commands a second, after a burst of 6. Each thing that
  is set, such as the color and the brightness, is a command.
- When Govee has had too many requests, it is asked again after the time it
  gives. If that is more than 10 seconds, requests fail until then.

Run a single backend instance. Each one counts only its own requests.

## Without an account

`FakeGovee` behaves like Govee, for tests and local development. Its account has
a color light with local control, a color light without, a white light, a color
light without power, a thermometer and a group, whose IDs are in `FAKE_GOVEE`.

```ts
import {
  FAKE_GOVEE,
  FakeGovee,
} from '@beverts312/backstage-plugin-govee-node/testUtils';

const fake = new FakeGovee({ rateLimit: false, stateDelayMs: 0 });
const cloud = await fake.listen(); // use cloud.url as `apiUrl`
fake.changeLight(FAKE_GOVEE.whiteLight, { powerSwitch: 1 }); // the Govee app
fake.refuseRequests(1, { retryAfterSeconds: 2 });
await cloud.close();
```

By default it has Govee's limits, and takes 1.5 seconds to know the state after
a change. A `govee.apiUrl` over `http://` is only allowed on `localhost`.
[`packages/dev-backend`](../../packages/dev-backend/README.md) runs one.

`fake.listenLocal({ replyPort })` also makes the color light listen for local
control over UDP, on this machine. A real light always uses ports 4001 to 4003.
Here `scanPort` and `commandPort` are free ones unless given, so tests can run at
the same time. `govee-node` does not use local control yet
([#227](https://github.com/beverts312/backstage-v2/issues/227)).

## Not checked with real lights

This follows
[Govee's API reference](https://developer.govee.com/reference/get-you-devices),
but has only been used with a fake API.
[#230](https://github.com/beverts312/backstage-v2/issues/230) is to check it
with real lights.
