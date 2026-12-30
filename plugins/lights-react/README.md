# lights-react

Light controls, shared by plugins that control lights. A plugin brings its own
API, permission and texts, so each keeps its own backend and access rules.

```tsx
import {
  LightControls,
  useLight,
} from '@beverts312/backstage-plugin-lights-react';

function MyControls({ id }: { id: string }) {
  const api = useApi(myLightsApiRef);
  const client = useMemo(
    () => ({
      load: () => api.getLight(id),
      change: (change: LightStateChange) => api.changeLight(id, change),
    }),
    [api, id],
  );
  const concerns = useCallback((event: MyEvent) => event.id === id, [id]);
  const { snapshot, change } = useLight({
    client,
    channel: 'my-lights',
    concerns,
  });
  return (
    <LightControls
      snapshot={snapshot}
      onChange={change}
      permission={myControlPermission}
      texts={MY_TEXTS}
    />
  );
}
```

- **`useLight`** has the live state of a light. A change shows at once and is
  undone if it fails. Requests are sent one at a time, and changes made meanwhile
  are merged, so a slider can be dragged freely. If your lights have a request
  limit, set `changeIntervalMs` to send fewer. For a page of your own, use
  [live-reload-react](../live-reload-react/README.md), as this does.
- **`LightControls`** shows what the light supports of on and off, brightness,
  color and white temperature. The controls are disabled without the permission,
  or when the light is not reachable.
- **`LightLoadError`** explains a failed request, using your `LightTexts` for a
  503 and a 404. For a 429 it shows the backend's message.
- **`DevicesBlueprint`** adds your lights or other devices to the page of the
  [lights](../lights/README.md#adding-devices) plugin. **`stateOfLight`** gives the
  state of a light as that page needs it.

The types are in [lights-common](../lights-common/README.md).
