# protect-node

A node library for backend plugins that read UniFi Protect. It gives a plugin a
service, `protectServiceRef`, for the consoles in the app config: their sensors,
cameras and floodlights with live state, and snapshots. It uses the console's
local API, and only ever reads from it.

**This isn't an alarm.** Don't rely on it for leaks or break-ins. Smoke and
carbon monoxide are left out on purpose.

## Using it

```ts
import { protectServiceRef } from '@beverts312/backstage-plugin-protect-node';

env.registerInit({
  deps: { protect: protectServiceRef },
  async init({ protect }) {
    const devices = await protect.listDevices('home');
    const door = devices.find(({ name }) => name === 'Front door')!;
    door.state.contact; // { open: false, lastChangedAt: … }, or undefined if not known
    protect.subscribe(event => {
      // The state, the devices or the connection changed.
    });
  },
});
```

**The service does not check permissions.** Motion and open doors show whether
someone is home, and a snapshot shows the inside, so a plugin that shows them has
to check that itself. The
[smart home plugin](../smart-home-backend/README.md#permissions) does, by what a device
can do, and Protect has no permissions or lists of its own.

- State comes from the console's two WebSockets, so reading it causes no
  requests. Only a snapshot does.
- **What isn't known is left out**, such as a value that is turned off. Don't
  show it as closed, dry or still.
- While a console is offline, its devices stay, with `connected: false` and
  `observedAt` for when they were last right. After a start, they are an error
  until it was reached once.
- Cameras only tell about motion in events. While those are missed, `motion` is
  left out. Motion whose end never comes stops after 5 minutes.
- Any detection by a camera counts as motion. Whether it was a person, a vehicle
  or an animal is dropped.
- Protect has the time of a leak, but not whether it goes on. If a leak was
  already there when the backend started, `leak` is left out until the console
  says that it is over or that there is a new one.
- `getSnapshot` gives `undefined` for a camera that the console can't get an image
  from, such as some of other vendors.

| Error                     | When                                             |
| ------------------------- | ------------------------------------------------ |
| `ServiceUnavailableError` | the console is offline, or refuses the API key   |
| `NotFoundError`           | there is no such console in config, or no camera |

## Connecting a console

To see its devices in Backstage, follow
[the guide](../smart-home-backend-module-protect/README.md#from-an-api-key-to-a-sensor-in-a-room).

```yaml
protect:
  consoles:
    - name: home # one of ubiquiti.consoles, whose settings it uses
      # apiKey: ${PROTECT_API_KEY} # only if Protect needs a key of its own

    - name: cabin # one that isn't there, such as a recorder without UniFi Network
      host: ${CABIN_NVR_HOST}
      certificate:
        $file: ./cabin.pem
      apiKey: ${CABIN_API_KEY}
```

Without `protect.consoles`, it does nothing. A console in `ubiquiti.consoles`
isn't used for Protect until it is listed here. A bad config stops the backend
from starting, but a console that is offline does not. It needs Protect 7.2 or
later, and logs an error if it is older.

To make a key and get the certificate, see
[ubiquiti-node](../ubiquiti-node/README.md#connecting-a-console). **Make the key
as an admin who can only view**: with one of a full admin, whoever has the key can
also change cameras.

What was tried on a real console, and what wasn't, is in
[docs/official-api.md](docs/official-api.md). Doors, leaks, floodlights, snapshots of
UniFi cameras and keys that can only view follow Ubiquiti's documentation, and were
not tried with real ones.

## Without a console

`FakeProtectConsole` behaves like Protect on a console, for tests and local
development. It has a recorder and, with their IDs in `FAKE_PROTECT`:

- **Sensors:** one on a window with every measure, one on a door, one for leaks, and one
  that is offline with a low battery.
- **Cameras:** one, and one that is offline. The snapshot is a drawing.
- **A floodlight**, paired with the first camera.

```ts
import {
  FAKE_PROTECT,
  FakeProtectConsole,
} from '@beverts312/backstage-plugin-protect-node/testUtils';

const fake = new FakeProtectConsole();
const server = await fake.listen(); // use server.url as `host`
fake.setOpen(FAKE_PROTECT.doorSensor, true);
fake.setMotion(FAKE_PROTECT.camera, true);
fake.setLeak(FAKE_PROTECT.leakSensor, true);
fake.dropConnections(); // the console can be reached, but has to be connected to again
fake.setOnline(false);
await server.close();
```

With `beside: new FakeUnifiConsole().handler`, it is one console with UniFi Network. There
is no config that turns the fake on, so a real backend can't use it by mistake.
