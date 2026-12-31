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
thermostats has to do that itself, or use the
[smart home plugin](../smart-home-backend-module-nest/README.md), which does.

- Temperatures are in Celsius. `scale` is the unit that the thermostat shows.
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

First install the
[smart home plugin](../smart-home-backend-module-nest/README.md#installation), which shows the thermostats.

Most of this is in Google's consoles. You need:

- A thermostat that works with a **Google account**. Google does not support old Nest
  accounts here.
- **The personal Google account that owns the home**, such as one at gmail.com. Google
  does not accept Google Workspace accounts for Device Access.
- **US$5.** Google documents a one-time fee for each account, which it does not refund.

There are two kinds of project, each with an ID of its own: a _Google Cloud project_,
and a _Device Access project_. The Google Cloud project can be in another account, such
as one of your organization.

### Google Cloud

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project,
   or choose one.
2. Open **Google Auth Platform** and set up the app. For the audience, choose
   **External**. Then choose **Publish app**, so that the status is **In production**.
   **In "Testing", the sign-in stops working after 7 days.** You don't need to have the
   app verified for your own home.
3. Under **Clients**, create one of the type **Web application**, with
   `https://www.google.com` as an authorized redirect URI. Keep its ID and secret.
4. Run this in [Cloud Shell](https://shell.cloud.google.com/), with your project's ID
   in the first line. It turns on the APIs, and makes a topic for Google to tell about
   changes, a subscription for Backstage to read them, and a key to do that:

   ```sh
   PROJECT=your-google-cloud-project

   gcloud config set project "$PROJECT"
   gcloud services enable smartdevicemanagement.googleapis.com pubsub.googleapis.com
   gcloud pubsub topics create nest-events
   gcloud pubsub topics add-iam-policy-binding nest-events \
     --member=group:sdm-publisher@googlegroups.com --role=roles/pubsub.publisher
   gcloud pubsub subscriptions create nest-backstage \
     --topic=nest-events --expiration-period=never
   gcloud iam service-accounts create nest-events
   gcloud pubsub subscriptions add-iam-policy-binding nest-backstage \
     --member="serviceAccount:nest-events@$PROJECT.iam.gserviceaccount.com" \
     --role=roles/pubsub.subscriber
   gcloud iam service-accounts keys create nest-events.json \
     --iam-account="nest-events@$PROJECT.iam.gserviceaccount.com"
   ```

   Download `nest-events.json`, and delete it from Cloud Shell. If the last command is
   refused, your organization does not allow such keys. You can go on without events:
   changes made on the thermostat then take up to 30 seconds to show.

### Device Access

5. Open the
   [Device Access Console](https://console.nest.google.com/device-access/), **signed in
   to the personal account that owns the home**. This can't be changed later. Accept the
   terms, and pay the fee if it asks for it.
6. Create a project with the client ID from step 3. Enable events, with the topic
   `projects/<Google Cloud project>/topics/nest-events`. Keep the project ID that you
   get, which looks like `32c4c2bc-fe0d-461b-b51c-f3885afff2f0`. The level "Sandbox" is
   enough for your own home.

### Sign in

7. Run this script from this repository, on your own computer. It needs Node 20 or later:

   ```sh
   node plugins/nest-node/scripts/sign-in.mjs
   ```

   It asks for the project ID, client ID and secret, and gives you a link. Open it with
   the same personal account, and allow access to the home and its thermostats. When
   Google says that it hasn't verified the app, which is your own, choose **Advanced**
   and go on. You end on google.com: paste the whole address of that page in the script.

   The script lists your thermostats, which Google also needs before it sends events, and
   prints the settings for the next step.

**These settings give access to your thermostats, and any cameras you allowed, so keep
them out of git.** To take the access away, remove it from the
[connections of your Google account](https://myaccount.google.com/connections).

### Configure Backstage

Set what the script printed in the backend's environment, put `nest-events.json` where
the backend can read it, and add this to the config:

```yaml
nest:
  projectId: ${NEST_PROJECT_ID}
  clientId: ${NEST_CLIENT_ID}
  clientSecret: ${NEST_CLIENT_SECRET}
  refreshToken: ${NEST_REFRESH_TOKEN}
  # Leave this out if you have no key for events.
  events:
    subscription: projects/<Google Cloud project>/subscriptions/nest-backstage
    keyFile: local/nest-events.json
  # Who owns the entities.
  catalog:
    owner: group:default/home
  # The lowest and highest temperature that can be set through Backstage.
  limits:
    minCelsius: 10
    maxCelsius: 30
```

Who may control thermostats is up to `smart-home.thermostat.control`. In this repository, those are
[`smartHome.admins` and `smartHome.access.thermostat.controllers`](../permission-backend-module-app-policy/README.md).

With this repository's Docker setup,
[the settings, config and key go in `deploy/`](#with-docker).

Restart the backend. The thermostats are at `/smart-home`, and in the catalog as devices.
If something is wrong:

| You see                         | Because                                                                                                                                                                                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| "No access to partner"          | the Device Access project is in an account that does not own the home. Make it again in the one that does                                                                                                                                                    |
| "Access denied" at Google       | the app is still in "Testing". Publish it, as in step 2                                                                                                                                                                                                      |
| no thermostats, and no error    | one of the first four settings is not in the config the backend uses. If they come from the environment, check that the backend gets them                                                                                                                    |
| "Nest is not available"         | Google can't be reached, or refuses the sign-in. The backend log says which                                                                                                                                                                                  |
| it stops working after 7 days   | the app was in "Testing" when you signed in. Publish it, and sign in again                                                                                                                                                                                   |
| changes take a while to show    | events don't come in. The backend log says why. If it only says "Waiting for the first Nest event", change something on the thermostat. If that doesn't help, check that Device Access has the topic of your subscription, and that Google may publish to it |
| the controls are disabled       | you may not control thermostats, or this one is offline                                                                                                                                                                                                      |
| your temperature sensors aren't | Google's official API does not have them. A thermostat gives the temperature of the sensor that is active, and doesn't say which that is. [Why there is no other way](docs/sensors.md)                                                                       |

### Settings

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

The steps above say how to get these. Without the first four, there are no thermostats. A bad config stops the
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
