# @beverts312/backstage-plugin-nest

Controls for Nest thermostats in Backstage. Built on the new frontend system.

![The card of a thermostat on its entity page](docs/controls.png)

## Getting started

From no account with Google's Device Access to a template that sets your thermostats.

### 1. Install the plugins

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-nest
yarn --cwd packages/backend add @beverts312/backstage-plugin-nest-backend @beverts312/backstage-plugin-catalog-backend-module-nest
```

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-nest-backend'));
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-nest'));
```

Apps that use package discovery (`app.packages: all`) pick up the frontend plugin
automatically. For live updates, install `@backstage/plugin-signals` and its backend
too. Without them, the state is refreshed every 30 seconds.

The app in this repository has all of this.

### 2. Connect your account

Most of this is in Google's consoles. You need:

- A thermostat that works with a **Google account**. Google does not support old Nest
  accounts here.
- **The personal Google account that owns the home**, such as one at gmail.com. Google
  does not accept Google Workspace accounts for Device Access.
- **US$5.** Google documents a one-time fee for each account, which it does not refund.

There are two kinds of project, each with an ID of its own: a _Google Cloud project_,
and a _Device Access project_. The Google Cloud project can be in another account, such
as one of your organization.

#### Google Cloud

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

#### Device Access

5. Open the
   [Device Access Console](https://console.nest.google.com/device-access/), **signed in
   to the personal account that owns the home**. This can't be changed later. Accept the
   terms, and pay the fee if it asks for it.
6. Create a project with the client ID from step 3. Enable events, with the topic
   `projects/<Google Cloud project>/topics/nest-events`. Keep the project ID that you
   get, which looks like `32c4c2bc-fe0d-461b-b51c-f3885afff2f0`. The level "Sandbox" is
   enough for your own home.

#### Sign in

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

#### Configure Backstage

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
  # Who may control the thermostats. Nobody, until you say so.
  admins:
    - group:default/home
  # Who owns the entities.
  catalog:
    owner: group:default/home
  # The lowest and highest temperature that can be set through Backstage.
  limits:
    minCelsius: 10
    maxCelsius: 30
```

`nest.admins` is read by this repository's permission policy. With another policy,
[decide there](../nest-backend/README.md#permissions) who gets `nest.state.control`.

With this repository's Docker setup,
[the settings, config and key go in `deploy/`](../nest-node/README.md#with-docker).

Restart the backend. The thermostats are at `/nest`, and in the catalog as resources.
If something is wrong:

| You see                         | Because                                                                                                                                                                                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| "No access to partner"          | the Device Access project is in an account that does not own the home. Make it again in the one that does                                                                                                                                                    |
| "Access denied" at Google       | the app is still in "Testing". Publish it, as in step 2                                                                                                                                                                                                      |
| "No Nest account is set up"     | one of the first four settings is not in the config the backend uses. If they come from the environment, check that the backend gets them                                                                                                                    |
| "Nest is not available"         | Google can't be reached, or refuses the sign-in. The backend log says which                                                                                                                                                                                  |
| it stops working after 7 days   | the app was in "Testing" when you signed in. Publish it, and sign in again                                                                                                                                                                                   |
| changes take a while to show    | events don't come in. The backend log says why. If it only says "Waiting for the first Nest event", change something on the thermostat. If that doesn't help, check that Device Access has the topic of your subscription, and that Google may publish to it |
| the controls are disabled       | you are not in `nest.admins`, or the thermostat is offline                                                                                                                                                                                                   |
| your temperature sensors aren't | Google's official API does not have them. A thermostat gives the temperature of the sensor that is active, and doesn't say which that is. [Why there is no other way](../nest-node/docs/sensors.md)                                                          |

To also show the temperature and humidity of thermostats in the rooms of a floor plan, add
the [module for the sensors plugin](../sensors-backend-module-nest/README.md).

### 3. Add a template

Copy [`nest-template.yaml`](../../packages/dev-backend/examples/nest-template.yaml) to
where your catalog reads templates from, and change its `spec.owner`. The action it uses
needs `nest` in
[`backend.actions.pluginSources`](../nest-backend/README.md#templates-and-ai-agents).

### 4. Run it

Open **Create**, choose **Set Nest thermostats**, pick your thermostats and run it. You
have to be in `nest.admins`: templates run as the user who starts them. For anyone else
the step fails with `403 Forbidden`, and so does the template.

## The page

![All thermostats on one page](docs/page.png)

`/nest` has all thermostats with the same readings and controls, a filter by name or
room, and links to their entities. To leave it out, add `page:nest: false` to
`app.extensions` in the app config.

With the [lights](../lights/README.md) plugin, the same thermostats are also on its page
(`devices:nest`), `/devices`.

Leaving it open costs nothing at Google when `nest.events` is set up: open pages share
what the backend knows. Without events, the backend reads the thermostats again at most
every 30 seconds while a page is open, however many there are.

## The card

`entity-card:nest/controls` is on the entity page of every Nest thermostat. It shows
the temperature, the humidity and whether it heats or cools now, and sets the target,
the mode and eco.

- Temperatures are in the unit that the thermostat shows. A click is one degree
  Fahrenheit, or half a degree Celsius, and stops at `nest.limits`.
- **A change is sent a second after the last click**, as Google allows five commands a
  minute. If it fails, the card says why and goes back.
- The target can't be set while the thermostat is off or in eco. The card says so.
- After a new mode, it can take a few seconds until the thermostat reports the
  temperature that goes with it.
- Users without `nest.state.control` only see it.

To use the same controls elsewhere, there is `NestControls`, which takes a `deviceId`.

## On floor plans

With the [places](../places/README.md) plugin, clicking a thermostat on a floor plan opens an overlay with the same readings and controls as the card.

## More

- [nest-backend](../nest-backend/README.md): permissions, the API, and the actions for
  templates and AI agents.
- [catalog-backend-module-nest](../catalog-backend-module-nest/README.md): the entities,
  and how to put a thermostat in a room.
- [nest-node](../nest-node/README.md): request limits, and using the thermostats in your
  own backend plugin.

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md#fake-nest-account),
which has a fake account, and `yarn start` here. Then open `/nest`, or
`/catalog/default/resource/nest-thermostat-e28aca15ff7e`.

The e2e tests also run in CI. To run only them, from the root directory:

```sh
E2E_ONLY=nest yarn test:e2e --project=@beverts312/backstage-plugin-nest
```
