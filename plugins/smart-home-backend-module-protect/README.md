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

You need Protect 7.2 or later, and a backend that can reach the console over your network.

1. **Make an API key** for an admin who can only view, and save the console's certificate, as in
   [Connecting a console](../ubiquiti-node/README.md#connecting-a-console). With the key of a full admin, whoever
   has it can also change your cameras. If you use the [ubiquiti](../ubiquiti/README.md) plugin with this
   console already, its key and certificate are used, so skip this if that key can only view.

2. **Add it to the config:**

   ```yaml
   protect:
     consoles:
       - name: home # leave out the rest if it is in ubiquiti.consoles
         host: ${UNIFI_HOST}
         certificate:
           $file: ./unifi.pem
         apiKey: ${UNIFI_API_KEY}
     catalog:
       owner: group:default/home
   ```

3. **Say who may see what.** Nobody but `admins` sees anything until you do. This is for the devices of every
   vendor, and not only of Protect:

   ```yaml
   smartHome:
     admins: [group:default/home] # everything below
     access:
       sensor:
         readers: [group:default/family] # readings, open doors, and motion, also at cameras
       camera:
         readers: [group:default/family] # whether cameras are online
         viewers: [group:default/parents] # images. They have to be readers too
   ```

   This repository's permission policy reads these. With another policy,
   [decide there](../smart-home-backend/README.md#permissions), and keep these for live updates. Everyone who can
   read the catalog sees which devices there are, with their names.

4. **Restart the backend**, and open `/smart-home`. After a minute at most, the devices are there, by their names in
   Protect. If not, that page says that the console isn't available, and the backend's log has the reason.

5. **Put a sensor in its room.** This needs the [places](../places/README.md) plugin with a building, and
   `places.placement.write`. On `/smart-home`, choose **Set rooms**, then **Set room** on the sensor. In a few
   seconds its readings are in that room on the floor plan. [Drag it](../places/README.md#things) to its spot there.

6. **Try it:** open the door that the sensor is on. It shows on its page within a second or so, without a reload.

### If a camera was imported as a network client

A camera that you [imported](../ubiquiti/README.md) from the **Clients** tab is in the catalog twice: as the
`Resource` that you imported, and as the `Device` from Protect. To replace the first and keep its room:

1. On the page of the `Resource`, note the place in its **Located in** card. If it is on the floor plan, note where.
2. Put the `Device` in the same place, in one of these ways:
   - If the file of the room has the old one in its `contents`, change only the `ref` there to that of the
     `Device`, such as `device:protect-camera-0000000000000000000000c1`. It then keeps its position.
   - If the file of the camera has the annotation `places.beverts312.io/located-in`, choose **Set** on the page of the
     `Device`, and drag it to its spot.
3. Change what else has the ref of the old one, such as a `dependsOn`.
4. Delete the file of the old one, in `ubiquiti/<console>-<site>/` of your catalog repo.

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
- Sensors also have their battery, whether they were tampered with, and if they are on a door, window or garage
  door. Protect says when there was tampering, and it isn't known when it forgets that.
- **A snapshot is taken by the camera when you ask**, and shared with others who ask within 5 seconds. It takes
  `smart-home.camera.view`. Some cameras of other vendors have none, and one that is offline says so.
- **There is no live video.**
- Nothing can be changed, so templates and AI agents can only get the state.
