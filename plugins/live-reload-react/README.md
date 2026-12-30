# live-reload-react

A hook that keeps a page up to date, for plugins whose backend sends
[signals](https://backstage.io/docs/notifications/#signals) when something changes.

```tsx
import { useLiveReload } from '@beverts312/backstage-plugin-live-reload-react';

const concerns = useCallback((event: MyEvent) => event.id === id, [id]);
const reload = useCallback(() => {
  /* get it from the backend again */
}, []);
useLiveReload({ channel: 'my-plugin', concerns, reload });
```

It calls `reload` after each message on the channel that `concerns` accepts, and every
30 seconds while the page is visible. The latter is for apps without the signals
plugin, and for messages that were missed. It doesn't call it at first, so do that
yourself. Both functions must be stable.

For a list where many things can change at once, set `coalesceMs`. `reload` is then
called that long after a message, once for all messages that came meanwhile.
