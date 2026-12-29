# kasa-backend

The backend of the Kasa plugin. **It has no API yet**, and is neither published
nor in the app's backend: that comes with
[#393](https://github.com/beverts312/backstage-v2/issues/393). So far it has:

- **Connections** to the Kasa devices in the catalog.
- **Permissions**: `kasa.state.read` to see devices and whether they are on, and
  `kasa.state.control` to switch and dim them.
- **`KasaController`**: what the API will use. It checks those permissions, and
  records changes.

## Connecting devices

The devices are those in the catalog. Their addresses come from UniFi, so this needs
[a UniFi console](../ubiquiti-node/README.md) in `ubiquiti.consoles`.

1. [Import the device](../ubiquiti/README.md) from the **Clients** tab of its UniFi
   site, or write its entity yourself.
2. Add `kasa.beverts312.io/device: 'true'` to it:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name: desk-strip
  title: Desk strip
  annotations:
    ubiquiti.beverts312.io/client-mac: '00:00:5e:00:53:32'
    kasa.beverts312.io/device: 'true'
    # Optional, see below.
    kasa.beverts312.io/protected: '3'
spec:
  type: power-strip
  owner: group:default/home
```

A power strip is one entity, with all its outlets. The kind and type can be anything.

The catalog and UniFi are read every 30 seconds, so a device that gets another
address is found again, and none need a reserved one. While UniFi can't be reached,
devices are looked for where they last were. After Backstage restarts, they stay
offline until UniFi answers.

Not supported are bulbs, light strips, Tapo devices, and Kasa devices whose
firmware needs a TP-Link login. **A firmware update can add that login**, so turn
off automatic updates in the Kasa app. Such a device refuses the connection, and
is offline here. [`check-real-devices.mjs`](../kasa-node/docs/real-devices.md#checking-the-devices)
shows which of yours work.

**Anyone on your network can switch these devices**, with or without Backstage.
They have no password.

## Protecting devices

A plug can power anything. What must stay on, such as a freezer or the router, can be
protected with `kasa.beverts312.io/protected` on its entity: `'true'` for the whole
device, or the numbers of outlets of a strip, such as `'1,3'`.

These can be seen, but nobody can switch them from Backstage. A strip with a
protected outlet can't be switched as a whole. In doubt more is protected, for
example the whole strip if it doesn't have that outlet, and the log says so.

**Whoever can change the entity can also take its protection away.** It is there to
prevent accidents, and is no defense against people who may edit the catalog.

## Who may do what

The app's
[permission policy](../permission-backend-module-app-policy/README.md) lets
signed-in users see devices, and only `kasa.admins` control them:

```yaml
kasa:
  admins:
    - group:default/home
```

With no `kasa.admins`, nobody can control devices. Static tokens never can, as only
users may. Admins can't switch
[protected devices](#protecting-devices) either.

## Audit events

Every attempt to change a device is an audit event, `kasa.state-change`, with the
user, the device, the change and the outcome. That includes refused ones, also for
protected devices.

Switching a strip takes a command for each outlet. If a later one fails, the event
says that the change failed, although the first ones worked.
