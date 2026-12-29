# kasa-backend

The backend of the Kasa plugin. **It has no API yet**, and is neither published
nor in the app's backend: that comes with
[#393](https://github.com/beverts312/backstage-v2/issues/393). So far it has:

- **Permissions**: `kasa.state.read` to see devices and whether they are on, and
  `kasa.state.control` to switch and dim them.
- **`KasaController`**: what the API will use. It checks those permissions, and
  records changes.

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
[protected devices](../kasa-node/README.md#protecting-devices) either.

## Audit events

Every attempt to change a device is an audit event, `kasa.state-change`, with the
user, the device, the change and the outcome. That includes refused ones, also for
protected devices.

Switching a strip takes a command for each outlet. If a later one fails, the event
says that the change failed, although the first ones worked.
