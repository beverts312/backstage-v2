# smart-home-backend-module-protect

Connects the sensors, cameras, floodlights and recorders of UniFi Protect to the
[smart home plugin](../smart-home-backend/README.md), to see them on its page, entity pages and floor plans.

**This isn't an alarm.** Don't rely on it for leaks or break-ins.

## Installation

Set up the [smart home backend](../smart-home-backend/README.md#install) and
[page](../smart-home/README.md#installation) first.

```sh
yarn --cwd packages/backend add @beverts312/backstage-plugin-smart-home-backend-module-protect @beverts312/backstage-plugin-catalog-backend-module-protect
```

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-protect'),
);
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-protect'),
);
```

The second one has the [entities](../catalog-backend-module-protect/README.md). Without `protect.consoles` in the
config, both do nothing.

## From an API key to a sensor in a room

Motion, temperature, humidity, light and battery were tried with a real sensor. Doors, leaks, floodlights, snapshots
of UniFi cameras and keys that can only view follow Ubiquiti's documentation, and were not. See
[official-api.md](../protect-node/docs/official-api.md).

### Before you start

- **A console with Protect 7.2 or later**, which the backend can reach over your network. The key is made in UniFi
  Network, 9.1 or later. This guide doesn't cover a recorder without that.
- **The packages above**, with the smart home backend and page.
- **To put sensors in rooms** (steps 5 and 6), the [places](../places/README.md) plugin and
  [its backend](../places-backend/README.md), with:
  - `places.catalogRepo`, which is a GitHub repo, and a token that can write to it.
  - A building with a room, directly in the `places` folder of that repo. See
    [Your first building](../places/README.md#your-first-building).
  - The permissions `places.placement.write` and `places.layout.write`. With this repository's policy, members of
    `places.admins` have both. `smartHome.admins` doesn't give them.

### 1. Make an API key and save the certificate

Do both as in [Connecting a console](../ubiquiti-node/README.md#connecting-a-console). Make the key as an admin who can
**only view**: with that of a full admin, whoever has it can also change your cameras.

If the [ubiquiti](../ubiquiti/README.md) plugin uses this console already, you have both. Only check that its key is of
an admin who can only view.

### 2. Add the console to the config

```yaml
protect:
  consoles:
    - name: home
      # Leave out the rest if `home` is in ubiquiti.consoles.
      host: ${UNIFI_HOST}
      certificate:
        $file: ./unifi.pem # beside this config file
      apiKey: ${UNIFI_API_KEY}
  catalog:
    owner: group:default/home
```

Set `UNIFI_HOST` and `UNIFI_API_KEY` in the environment of the backend. If `UNIFI_HOST` isn't set, the backend
doesn't start, and says that a certificate is only for a console with a host.

### 3. Say who may see what

> **Do this before you restart.** With Backstage's default policy, everyone who is signed in sees motion, open doors
> and the images of cameras.

**With this repository's policy**, only `admins` see any of it until you add others. The lists take groups and users:

```yaml
smartHome:
  admins: [group:default/home] # all of this
  access:
    sensor:
      readers: [group:default/family] # readings, open doors, and motion, also at cameras
    camera:
      readers: [group:default/family] # whether cameras are online
      viewers: [group:default/parents] # images. They have to be readers too
```

**With another policy**, decide there about `smart-home.sensor.read`, `smart-home.camera.read` and
`smart-home.camera.view`. Keep the lists too, as they say who gets live updates.

Either way, this is for the devices of every vendor, and not only of Protect. Everyone who can read the catalog sees
which devices there are, with their names.

### 4. Restart the backend

Open `/smart-home`. Within about a minute, the devices are there, by their names in Protect. If they aren't:

| The page says                                    | What to do                                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| UniFi Protect is not available                   | Look for `Protect on 'home' is offline` in the backend's log, which says why                           |
| Some devices of UniFi Protect can't be reached   | The same, if you have several consoles. Only one of them has the problem                               |
| Nothing about Protect                            | The backend didn't read `protect.consoles`, or a package is missing. Check step 2 and the installation |
| You are not allowed to see the state of a device | See step 3                                                                                             |

### 5. Put a sensor in its room

On `/smart-home`, choose **Set rooms**, and then **Set room** on the sensor. That is a commit in the repo of the
catalog, and takes a few seconds to show.

- **There is no such button?** The backend of places is missing, or you don't have `places.placement.write`.
- **Without GitHub**, list the sensor in the `contents` of the room yourself, as `device:protect-sensor-<id>`. Its page
  has that name in the address.

### 6. See it on the floor plan

1. Open the **Floor plan** tab of the building, and choose a **Layer**, such as **Doors and windows** or
   **Temperature**. The room shows what its sensors measure, also if it isn't drawn yet.
2. To show the sensor at its own spot, [draw the room](../places/README.md#rooms) first. Then choose **Edit**, drag the
   sensor there from the [list of things](../places/README.md#things), and **Save**.

### 7. Try it

Wave in front of the sensor, or open the door that it is on. The plan and the sensor's page show it within a second or
so, without a reload. Motion can stay on for a minute or two after you leave.

- **It takes up to 30 seconds?** Live updates need `@backstage/plugin-signals-backend` in the backend and
  `@backstage/plugin-signals` in the app.
- **The temperature or humidity doesn't change?** The sensor we tried sends those, and light, only every 5 minutes.
- **It says that someone opened or moved it?** Moving a sensor, such as to mount it, counts as tampering. The warning
  goes away after 24 hours.
- **It doesn't show open or closed at all?** Say in Protect that the sensor is mounted on a door, window or garage
  door.

### If a camera was imported as a network client

A camera that you [imported](../ubiquiti/README.md) from the **Clients** tab is in the catalog twice: as the
`Resource` that you imported, and as the `Device` from Protect. To replace the first and keep its room:

1. On the page of the `Resource`, note the place in its **Located in** card, and where it is on the floor plan.
2. Put the `Device` in the same place: choose **Set** on its page. If the `Resource` is in the `contents` of the room,
   you can also change the `ref` there, such as to `device:protect-camera-0000000000000000000000c1`.
3. Put the `Device` on the plan where the old one was. The position doesn't come along, unless it is only in the YAML
   and the room was never changed in the editor.
4. Change what else has the ref of the old one, such as a `dependsOn`.
5. Delete the file of the old one, in `ubiquiti/<console>-<site>/` of your catalog repo.

The **Clients** tab still shows the camera as in the catalog, by its MAC address.

## What to know

| Device     | Capabilities       | Permission to see it                               |
| ---------- | ------------------ | -------------------------------------------------- |
| Sensor     | `sensor`           | `smart-home.sensor.read`                           |
| Floodlight | `sensor`           | `smart-home.sensor.read`                           |
| Camera     | `sensor`, `camera` | The same for motion, else `smart-home.camera.read` |
| Recorder   |                    | `smart-home.camera.read`                           |

- **Changes show within a second or so**, as the console pushes them. How many pages are open makes no
  difference to it: everything but a snapshot is from memory.
- **What isn't known is left out**, and never shown as closed, dry or still. While the console's events are
  disconnected, that is also the motion of cameras.
- **While a console is offline**, its devices show as offline with their last readings, and those of other
  consoles go on. The page says that some devices can't be reached, and the recorder shows which console it is.
- **Motion** whose end never comes stops after 5 minutes.
- **Who may see cameras but not sensors** doesn't see motion at a camera, and isn't told that something changed
  there.
- Sensors also have their battery, when they were last tampered with, and if they are on a door, window or garage
  door.
- **Tampering** is a warning, and under **Needs attention**, for 24 hours. Protect doesn't say when it is over, so after
  that the page of the sensor only says when it was.
- **A snapshot is taken by the camera when you ask**, and shared with others who ask within 5 seconds. It takes
  `smart-home.camera.view`. Some cameras of other vendors have none, and one that is offline says so.
- **There is no live video.**
- Nothing can be changed, so templates and AI agents can only get the state.
