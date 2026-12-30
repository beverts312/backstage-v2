# ring-node

`ringServiceRef` gives backend plugins the doorbells and cameras of a Ring account, through
[Ring's official API](https://developer.amazon.com/docs/ring/api-documentation.html): their events,
recordings, snapshots and live video.

> **The service doesn't check permissions.** What it gives shows people, and when they are home. Check
> the permissions of [ring-common](../ring-common/README.md) before you pass anything on.

[ring-backend](../ring-backend/README.md) links the account. Without it, nothing can be asked of Ring.

## Use

```ts
import { ringServiceRef } from '@beverts312/backstage-plugin-ring-node';

env.registerInit({
  deps: { ring: ringServiceRef },
  async init({ ring }) {
    const [device] = await ring.listDevices();
    const { events } = await ring.listEvents(device.deviceId, {
      kinds: ['ding', 'motion'],
    });
    const { stream, isPartial } = await ring.openRecording({
      deviceId: device.deviceId,
      start: new Date(events[0].start),
      end: new Date(events[0].end),
      audio: true,
    });
  },
});
```

- **Recordings are streams.** Ring gives at most 15 minutes at once. `splitRecording` makes parts of
  more. One minute is about 16 to 25 MB.
- **Nothing is from before the account was linked**, neither events nor recordings nor snapshots.
- **What was seen**, such as a person or a vehicle, is only in the `motion` event of `subscribe`.
  Ring's event history doesn't say it.
- **`subscribe`** tells about motion and doorbell presses as they happen. Their recordings come later.

| Error                     | Meaning                                                         |
| ------------------------- | --------------------------------------------------------------- |
| `RingLinkError`           | No account is linked, or its link has expired. See its `reason` |
| `NotFoundError`           | Ring doesn't have it, or Ring isn't configured                  |
| `RingNotReadyError`       | Ring isn't done with the recording. Try again in some seconds   |
| `RingRateLimitError`      | Too many requests                                               |
| `ServiceUnavailableError` | Ring can't be used now                                          |

No error has a token, a secret, a device ID or a URL of Ring.

## Configure

Create a private app in Ring's developer portal, and set:

```yaml
ring:
  clientId: ${RING_CLIENT_ID}
  clientSecret: ${RING_CLIENT_SECRET}
  hmacKey: ${RING_HMAC_KEY}
  # Encrypts Ring's tokens in the database: openssl rand -base64 32
  tokenKey: ${RING_TOKEN_KEY}
```

Without these four, Ring is off. With only some of them, the backend doesn't start.

## The link

Ring's refresh tokens work once and last about 30 days, and losing one means linking again. So only
this service refreshes them, for all plugins:

- They are encrypted with `ring.tokenKey`, and kept by the `RingLinkStore` that the backend of the
  Ring plugin passes to `useLinkStore`. Its `update` has to lock, so that only one backend refreshes.
- A new token is stored before it is used. If storing it fails, that is tried again.
- The link is refreshed every day, also if nobody uses it.

## Without an account

`FakeRing` behaves like Ring, for tests and local development: linking, tokens that work once,
devices, events, recordings, snapshots, live sessions and signed webhooks. Its account is linked
from the start, and has a doorbell, a camera with a battery, one with mains power, and one that is
offline. Their IDs are in `FAKE_RING`. Recordings and snapshots are a generated test pattern, and
live sessions have an answer but no video.

```ts
import {
  FAKE_RING,
  FakeRing,
} from '@beverts312/backstage-plugin-ring-node/testUtils';

const fake = new FakeRing({ webhookUrl: 'http://localhost:7007/webhook' });
const { url, close } = await fake.listen(); // use url as `ring.apiUrl`
ring.useLinkStore(fake.createLinkStore(tokenKey)); // with your `ring.tokenKey`
await fake.trigger(FAKE_RING.doorbell, { type: 'ding' });
fake.answerRecordings('not-ready', 'missing', 'partial'); // the next three
fake.refuseRequests(1, { retryAfterSeconds: 2 });
fake.expireAccessTokens();
await close();
```

`ring.apiUrl` can only be an `http://` URL on this machine.
[`packages/dev-backend`](../../packages/dev-backend/README.md#fake-ring) runs a fake.
