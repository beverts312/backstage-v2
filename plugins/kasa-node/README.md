# kasa-node

A node library for backend plugins that use TP-Link Kasa plugs, power strips,
wall switches and dimmers. It gives a plugin a service, `kasaServiceRef`, for the
devices in the app config. All plugins share what is known about them.

It talks to the devices over the local network, without TP-Link's cloud.

## Using it

```ts
import { kasaServiceRef } from '@beverts312/backstage-plugin-kasa-node';

env.registerInit({
  deps: { kasa: kasaServiceRef },
  async init({ kasa }) {
    const devices = await kasa.listDevices();
    const { deviceId } = devices.find(({ name }) => name === 'Desk lamp')!;
    await kasa.setState(deviceId, { on: true });
    await kasa.getState(deviceId); // { on: true, reachable: true }
    kasa.subscribe(event => {
      // The state or the devices turned out to be different.
    });
  },
});
```

**The service does not check permissions.** A plugin that lets users switch
devices has to do that itself. It does refuse to switch
[protected devices](#protecting-devices), whoever asks.

- Each outlet of a power strip is a device of its own. Switching the strip
  switches all of them.
- A brightness also turns a dimmer on.
- Devices don't tell about changes, so they are asked every 10 seconds.
- A device that is offline stays in the list, with `reachable: false` and its last
  state. After the backend starts, it is only known once it has answered:
  `listHosts` says which ones haven't.
- Before each change, the device is asked which one it is. So a change never goes
  to another device that got its address.
- If the answer to a command is lost, the command isn't sent again. The device is
  asked whether it worked.

To have the devices in the catalog, add
[catalog-backend-module-kasa](../catalog-backend-module-kasa/README.md).

| Error                     | When                                                        |
| ------------------------- | ----------------------------------------------------------- |
| `NotAllowedError`         | the device is protected, or an outlet of the strip is       |
| `ServiceUnavailableError` | the device can't be reached, or hasn't answered yet         |
| `NotFoundError`           | there is no such device                                     |
| `InputError`              | the change is not valid, or not something the device can do |
| `KasaCommandError`        | the device refuses the change                               |

## Connecting devices

```yaml
kasa:
  hosts:
    - 192.0.2.31
    - 192.0.2.32
```

To find the addresses, run
[`check-real-devices.mjs`](docs/real-devices.md#checking-the-devices). **Give each
device a reserved address in your router**, or it is offline when its address
changes.

`kasa.pollInterval` changes how often devices are asked, such as
`{ seconds: 30 }`. Without `kasa.hosts`, the plugin does nothing. A bad config
stops the backend from starting.

Not supported are bulbs, light strips, Tapo devices, and Kasa devices whose
firmware needs a TP-Link login. **A firmware update can add that login**, so turn
off automatic updates in the Kasa app. Such a device refuses the connection, and
shows as offline.

**Anyone on your network can switch these devices**, with or without Backstage.
They have no password.

## Protecting devices

A plug can power anything. What must stay on, such as a freezer or the router, can
be listed by MAC address:

```yaml
kasa:
  protected:
    - '00:00:5e:00:53:31' # the whole device
    - '00:00:5e:00:53:32/3' # the third outlet of a strip
```

These can be seen, but nobody can switch them from Backstage. A strip with a
protected outlet can't be switched as a whole. Protection follows a device to
another address. In doubt it protects more, for example the whole strip if it
doesn't have that outlet, and the log says so.

## Without devices

`kasa-node/testUtils` has a home with fake ones, which speak the real protocol.
Each listens at a port of its own, only on this machine:

```ts
import {
  FAKE_KASA,
  FakeKasa,
} from '@beverts312/backstage-plugin-kasa-node/testUtils';

const fake = await FakeKasa.start();
const config = new ConfigReader({ kasa: fake.config });
// ...
fake.devices.strip.set({ on: true, outlet: 2 }); // as if at the wall
fake.devices.plug.set({ online: false }); // as if unplugged
await kasa.setState(FAKE_KASA.dimmer, { brightness: 20 });
await fake.close();
```

| Name      | Device                                                                       |
| --------- | ---------------------------------------------------------------------------- |
| `plug`    | Coffee machine                                                               |
| `strip`   | Desk strip, with the outlets Monitor, Desk lamp and Freezer, a protected one |
| `switch`  | Porch light, which is on                                                     |
| `dimmer`  | Dining room, with weak Wi-Fi                                                 |
| `offline` | Garage fan, which doesn't answer until it is set online                      |

There is also an address that refuses connections, as devices that need a login do.
[dev-backend](../../packages/dev-backend/README.md#fake-kasa-devices) runs these too.

## With real devices

The protocol is not documented by TP-Link. This follows
[python-kasa](https://github.com/python-kasa/python-kasa), and **has not been
tried with real devices yet**. The [decision record](docs/real-devices.md) has
what is known of them so far.
