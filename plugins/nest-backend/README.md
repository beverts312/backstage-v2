# nest-backend

The backend of the Nest plugin. **It has no API yet**, and is neither published
nor in the app's backend: that comes with
[#333](https://github.com/beverts312/backstage-v2/issues/333). So far it has:

- **Permissions**: `nest.state.read` to see thermostats and what they report, and
  `nest.state.control` to set the temperature, mode and eco.
- **`NestController`**: what the API will use. It checks those permissions, and
  records changes.

## Who may do what

The app's
[permission policy](../permission-backend-module-app-policy/README.md) lets
signed-in users see thermostats, and only `nest.admins` control them:

```yaml
nest:
  admins:
    - group:default/home
```

With no `nest.admins`, nobody can control thermostats. Static tokens never can, as
only users may. Admins too can only set temperatures within
[`nest.limits`](../nest-node/README.md).

## Audit events

Every attempt to change a thermostat is an audit event, `nest.state-change`, with
the user, the thermostat, the change and the outcome. That includes refused ones.

One change can take several commands, such as turning eco off and then setting the
temperature. If a later one fails, the event says that the change failed, although
the first ones worked.
