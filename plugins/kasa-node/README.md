# kasa-node

A node library that talks to TP-Link Kasa plugs, power strips, wall switches and
dimmers over the local network, without TP-Link's cloud. It is what
[smart-home-backend-module-kasa](../smart-home-backend-module-kasa/README.md) uses, which finds
the devices in the catalog.

## Connecting your devices

From no config to switching your devices.

### 1. Check that yours can work

This is for Kasa plugs, power strips, wall switches and dimmers. Bulbs, light strips
and Tapo devices are not supported, nor are Kasa devices whose firmware needs a
TP-Link login. That depends on the firmware and not only on the model.
[A script](docs/real-devices.md#checking-the-devices) says which of yours
need one, and which models we have.

- **A firmware update can add that login**, and there is no way back. Turn off automatic
  updates in the Kasa app.
- **Anyone on your network can switch these devices**, with or without Backstage, as they
  have no password. Consider a network of their own that Backstage can reach.

### 2. Install the plugins

Install the [smart home plugin with its module for Kasa](../smart-home-backend-module-kasa/README.md#installation).

### 3. Connect UniFi

The addresses of the devices come from a UniFi console, which has to know them as
clients. [Connect it](../ubiquiti-node/README.md#connecting-a-console), and restart the
backend. Your site is then in the catalog if you also have the
[ubiquiti](../ubiquiti/README.md) plugin.

### 4. Add your devices to the catalog

[Import a device](../ubiquiti/README.md#4-import-a-client) from the **Clients** tab of
its site, and choose what it is under **Kasa device** in the dialog. You can also write the
entity yourself, with the MAC address that is in the Kasa app:

```yaml
apiVersion: smart-home.beverts312.io/v1alpha1
kind: Device
metadata:
  name: desk-strip
  title: Desk strip
  annotations:
    # Optional: shows it as in the catalog on the page of the UniFi site.
    ubiquiti.beverts312.io/client-mac: '00:00:5e:00:53:32'
spec:
  type: power-strip # or plug, switch or dimmer
  owner: group:default/home
  provider: kasa
  deviceId: '00:00:5e:00:53:32' # the MAC address, in lowercase and with colons
  vendor: Kasa
  capabilities: [switch] # for a dimmer: [light]
  protected: [3] # optional, see below
```

A power strip is one entity, with all its outlets. The folder has to allow the kind `Device` in
`catalog.locations`. Once the catalog has read the file, the device is at `/smart-home` within a minute.

### 5. Protect what must stay on

**Do this before you let anyone switch devices.** With `protected: true`, a device can't be switched
from Backstage, and with a list such as `[1, 3]` those outlets of a strip can't. Not even admins,
templates or AI agents can then switch it. Think of:

- a fridge or freezer
- medical devices
- the router, access points and switches, without which Backstage can't turn anything
  back on
- the computer that runs Backstage
- heaters, irons and whatever else is dangerous to turn **on** with nobody there

A strip with a protected outlet can't be switched as a whole. In doubt more is protected, for
example the whole strip if it doesn't have that outlet, and the log says so. If several entities are the
same device, what any of them protects is protected.

**Whoever can change the entity can also take its protection away.** It is there to
prevent accidents, and is no defense against people who may edit the catalog.

### 6. Say who may switch the rest

That takes `smart-home.switch.control`, and `smart-home.light.control` for dimmers. In this repository,
those are [`smartHome.admins` and the controllers in `smartHome.access`](../permission-backend-module-app-policy/README.md).
Open `/smart-home`, and switch a lamp. If something is wrong:

| You see                          | Because                                                                                                                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| the device is not there          | the catalog hasn't read it, or doesn't allow the kind `Device` in that folder                                                                                                              |
| "Kasa has no device for" it      | it was added in the last 30 seconds, or its `spec.deviceId` is not a MAC address as above. The backend log names those                                                                     |
| "Offline", and it never answered | UniFi doesn't have it as a client, the backend can't reach it, or it needs a TP-Link login. The backend log says why. If Backstage is in Docker, try the script of step 1 in the container |
| the switches are disabled        | you may not control switches, or the device is protected                                                                                                                                   |

### From the old Kasa plugin

Before, devices were entities of any kind with `kasa.beverts312.io/device: 'true'`. Change `apiVersion`, `kind`
and `spec` of each as above, and remove that annotation. **Turn `kasa.beverts312.io/protected` into
`spec.protected`**: a `Device` that still has the annotation is refused, so that nothing loses its protection
unnoticed. Its ref is then `device:…` instead of `resource:…`.

## Using it

```ts
import { createKasaService } from '@beverts312/backstage-plugin-kasa-node';

const kasa = createKasaService({ config, logger });
kasa.setDevices([
  {
    deviceId: '00:00:5e:00:53:31', // its MAC address
    name: 'Desk lamp',
    type: 'plug', // until it has said itself what it is
    host: '192.0.2.31',
    protected: false,
  },
]);
kasa.subscribe(({ deviceIds }) => {
  // These devices are different from before, or are new or gone.
});
kasa.listDevices(); // with their state, once they have answered
await kasa.setState('00:00:5e:00:53:31', { on: true });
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
