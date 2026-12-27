# govee-backend

The backend of the Govee plugin. **It has no API yet**, and is neither published
nor in the app's backend: that comes with
[#232](https://github.com/beverts312/backstage-v2/issues/232). So far it has:

- **Permissions**: `govee.state.read` to see lights, and `govee.state.control` to
  control them.
- **`GoveeController`**: what the API will use. It checks those permissions, and
  records changes.

## Who may do what

The app's
[permission policy](../permission-backend-module-app-policy/README.md) lets
signed-in users see lights, and only `govee.admins` control them:

```yaml
govee:
  admins:
    - group:default/home
```

With no `govee.admins`, nobody can control lights. Static tokens never can, as
only users may.

## Audit events

Every attempt to change a light is an audit event, `govee.state-change`, with the
user, the light, the change and the outcome. That includes refused ones.
