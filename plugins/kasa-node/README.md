# kasa-node

A node library that talks to TP-Link Kasa plugs, power strips, wall switches and
dimmers over the local network, without TP-Link's cloud. It is what
[kasa-backend](../kasa-backend/README.md) uses, which finds the devices in the
catalog. To set up Backstage for your devices, see there.

## Using it

```ts
import { createKasaService } from '@beverts312/backstage-plugin-kasa-node';

const kasa = createKasaService({ config, logger });
kasa.setDevices([
  {
    entityRef: 'resource:default/desk-lamp',
    name: 'Desk lamp',
    macAddress: '00:00:5e:00:53:31',
    host: '192.0.2.31',
    protected: false,
  },
]);
kasa.subscribe(({ entityRefs }) => {
  // These devices are different from before, or are new or gone.
});
kasa.listDevices(); // with their state, once they have answered
await kasa.setState('resource:default/desk-lamp', { on: true });
kasa.stop();
```

**The service does not check permissions.** What lets users switch devices has to
do that itself. It does refuse to switch protected devices, whoever asks.

- Call `setDevices` again when something is different. Devices that stay keep their
  connection. One whose address isn't known any more is looked for at the last one.
- A device is only used if it says that it has the right MAC address. It is asked
  before each change, so a change never goes to another one that got its address.
- To switch one outlet of a power strip, give its number as `outlet`. Without it, all
  of them are switched.
- A brightness also turns a dimmer on.
- Devices don't tell about changes, so they are asked every 10 seconds. For another
  time, set `kasa.pollInterval` in the app config, such as `{ seconds: 30 }`.
- A device that is offline has `reachable: false` and its last state. One that hasn't
  answered since the start has no state at all.
- If the answer to a command is lost, the command isn't sent again. The device is
  asked whether it worked.

| Error                     | When                                                        |
| ------------------------- | ----------------------------------------------------------- |
| `NotAllowedError`         | the device is protected, or an outlet of the strip is       |
| `ServiceUnavailableError` | the device can't be reached                                 |
| `NotFoundError`           | there is no such device                                     |
| `InputError`              | the change is not valid, or not something the device can do |
| `KasaCommandError`        | the device refuses the change                               |

## Without devices

`kasa-node/testUtils` has a home with fake ones, which speak the real protocol.
Each listens at a port of its own, only on this machine:

```ts
import {
  FAKE_KASA,
  FakeKasa,
} from '@beverts312/backstage-plugin-kasa-node/testUtils';

const fake = await FakeKasa.start();
kasa.setDevices(fake.sources);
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
| `login`   | Hallway lamp, which refuses connections, as devices that need a login do     |

[dev-backend](../../packages/dev-backend/README.md#fake-kasa-devices) runs these too.

## With real devices

The protocol is not documented by TP-Link. This follows
[python-kasa](https://github.com/python-kasa/python-kasa), and works with the
HS200, HS210, HS220, KP200 and KP400. The [decision record](docs/real-devices.md) has
what was checked, and what wasn't.
