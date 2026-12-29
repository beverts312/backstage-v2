# nest-node

A node library for backend plugins that use Nest thermostats. It gives a plugin a
service, `nestServiceRef`, for the thermostats of the Google account in the app
config. All plugins share what is known about them.

It uses Google's official Smart Device Management API. That has no individual
Nest Temperature Sensors: a thermostat only reports the one that is active.
[docs/sensors.md](docs/sensors.md) says why the unofficial ways aren't used.

## Using it

```ts
import { nestServiceRef } from '@beverts312/backstage-plugin-nest-node';

env.registerInit({
  deps: { nest: nestServiceRef },
  async init({ nest }) {
    const [{ deviceId }] = await nest.listDevices();
    await nest.getState(deviceId); // { temperatureCelsius: 19.2, mode: 'heat', … }
    await nest.setState(deviceId, { heatCelsius: 20 });
    nest.subscribe(event => {
      // The state or the devices turned out to be different.
    });
  },
});
```

**The service does not check permissions.** A plugin that lets users change
thermostats has to do that itself, with the permissions in `nest-common`.

- Temperatures are in Celsius. `nest-common` converts them to what a thermostat
  shows.
- A temperature can only be set in a mode that uses it, and not in eco. One change
  can do all of it: `{ eco: false, mode: 'heat', heatCelsius: 20 }`.
- In `heat-cool`, setting one temperature keeps the other. When the same change
  also sets that mode, it needs both.
- A waiting change is merged with a later one for the same thermostat.
- `getKnownStates` gives all states as they are known, and when that was last right.
  Use it to follow thermostats all the time, as it doesn't ask Google just because a
  state is old.
- After a change, `getState` gives what was asked for, until Google tells more.
  After only a new mode, or turning eco off, the temperatures are left out until
  they are known.

| Error                     | When                                                                |
| ------------------------- | ------------------------------------------------------------------- |
| `ServiceUnavailableError` | Google can't be reached, or the sign-in has expired                 |
| `NestRateLimitError`      | there were too many requests, and says how long to wait             |
| `NotFoundError`           | there is no such thermostat                                         |
| `InputError`              | the change is not valid, not possible now, or outside `nest.limits` |
| `NestCommandError`        | Google refuses the change                                           |

## Connecting an account

```yaml
nest:
  projectId: ${NEST_PROJECT_ID} # from the Device Access Console
  clientId: ${NEST_CLIENT_ID}
  clientSecret: ${NEST_CLIENT_SECRET}
  refreshToken: ${NEST_REFRESH_TOKEN}
  events:
    subscription: projects/<Google Cloud project>/subscriptions/<name>
    keyFile: local/nest-events.json
  limits: # what can be set through Backstage; these are the defaults
    minCelsius: 10
    maxCelsius: 30
```

The [guide of the Nest plugin](../nest/README.md#2-connect-your-account) has the
steps to get these. Without the first four, the plugin does nothing. A bad config stops the
backend from starting.

`events` is optional. With it, changes made elsewhere show within seconds. Without
it, a state can be 30 seconds old, and changes are only noticed when a plugin asks.
That is also so until the first event about a thermostat comes in, as a subscription
can be read even if Google sends nothing to its topic. The log says when it does:
`Nest events come in`.
Google's sign-in for Pub/Sub is separate: `keyFile` is the key of a service account
with the role **Pub/Sub Subscriber** on the subscription. Without `keyFile`,
[application default credentials](https://cloud.google.com/docs/authentication/application-default-credentials)
are used.

Run a single backend instance. Each event goes to only one of those that share a
subscription, and each one counts only its own requests.

### With Docker

With [`deploy/docker-compose.prod.yml`](../../deploy/docker-compose.prod.yml), put
the config and the key for events in `deploy/local/`, which git ignores:

```yaml
# deploy/local/app-config.local.yaml
nest:
  projectId: ${NEST_PROJECT_ID}
  clientId: ${NEST_CLIENT_ID}
  clientSecret: ${NEST_CLIENT_SECRET}
  refreshToken: ${NEST_REFRESH_TOKEN}
  events:
    subscription: projects/<Google Cloud project>/subscriptions/nest-backstage
    keyFile: local/nest-events.json
  admins:
    - group:default/home
```

```sh
# deploy/.env
BACKSTAGE_EXTRA_ARGS=--config local/app-config.local.yaml
NEST_PROJECT_ID=<from the Device Access Console>
NEST_CLIENT_ID=<the OAuth client>
NEST_CLIENT_SECRET=<its secret>
NEST_REFRESH_TOKEN=<from the sign-in script>
```

If you already have that file, for a Hue bridge for example, add `nest` to it.

## Request limits

This library stays within
[Google's limits](https://developers.google.com/nest/device-access/project/limits):

- A thermostat gets at most 5 commands a minute and 100 an hour, and all of them
  together 10 a minute. One change can take up to three commands.
- Once events come in, everything is read once an hour. Without them, only when a plugin
  asks, and at most every 30 seconds.
- A request that would have to wait for more than 10 seconds fails instead. When
  Google says that there were too many, nothing is sent until the time it gives.

## Without an account

`FakeNest` behaves like Google, for tests and local development: signing in, the
devices, commands and events. Its account has a thermostat that heats and cools, one
that only heats, one without a connection, and a camera. Their IDs are in
`FAKE_NEST`.

```ts
import {
  FAKE_NEST,
  FakeNest,
} from '@beverts312/backstage-plugin-nest-node/testUtils';

const fake = new FakeNest({ rateLimit: false, eventDelayMs: 0 });
const google = await fake.listen(); // use google.url as `apiUrl`
fake.changeThermostat(FAKE_NEST.heatCool, { eco: 'MANUAL_ECO' }); // by hand
fake.refuseRequests(1, { retryAfterSeconds: 2 });
await google.close();
```

By default it has Google's limits, and an event comes half a second after a change.
How it refuses a command is from Google's documentation, and not from a real
thermostat. A `nest.apiUrl` over `http://` is only allowed on `localhost`.
[`packages/dev-backend`](../../packages/dev-backend/README.md#fake-nest-account)
runs one.
