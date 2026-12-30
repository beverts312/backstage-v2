# Decision record: a real thermostat through Google's official API

- **Date:** 2026-12-28
- **Issue:** [#327](https://github.com/beverts312/backstage-v2/issues/327), part
  of the [Nest epic](https://github.com/beverts312/backstage-v2/issues/326)
- **Setup:** one thermostat on a personal Google account, read by hand from a Mac
- **Status:** decided and closed on 2026-12-30, with some checks
  [accepted as open](#accepted-without-a-recorded-check)

## Decision: use the official API for thermostats

The Smart Device Management (SDM) API gives all that the epic needs to read, and
events for changes.

**Assumed, not tested:** setting the temperature, mode and eco. Google documents
the commands, and other clients use them, so the plugins are built as if they
work. The first real test is when the backend is connected to the account.

## What was seen

The recorded responses are in [`official-api/`](official-api). IDs and the room's
name were replaced. Only what was looked at is in them, so the event leaves out the
other fields that Google sends, such as which device it is about.

| Seen                                                                        | What it means for the plugins                                                                             |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `customName` can be empty                                                   | The entity's title falls back to the room, which is the `displayName` in `parentRelations`                |
| Temperatures are not round: 9.9953 °C for eco, 17.926147 °C for a target    | Limits need a small tolerance. Round only to show a value                                                 |
| One step on a thermostat in Fahrenheit is 1 °F, so 0.5556 °C                | Step in the thermostat's own unit, from `Settings`                                                        |
| The `Fan` trait can be empty                                                | A trait being there does not mean that it has values                                                      |
| A target change sends the mode, eco and target traits, and no others        | Merge an event into the known state by trait. Don't replace the state with it                             |
| A pull gave messages out of order                                           | Compare the event's `timestamp`, not the order of arrival                                                 |
| Two messages had a `timestamp`, but no traits and no relation               | Ignore and acknowledge messages that are not understood. What they were is not known                      |
| A target change was published 0.4 seconds after the event's own `timestamp` | Fast enough for the epic's 10 seconds. The time from turning the thermostat to the event was not measured |

## Setting it up

This is how it was done here. To do it yourself, follow the
[guide of the Nest plugin](../../nest/README.md#2-connect-your-account).

1. **Google Cloud project:** enable the Smart Device Management API and the
   Pub/Sub API. It can belong to an organization.
2. **OAuth:** the user type has to be **External**, and the status **In
   production**. In "Testing", the sign-in ends after 7 days. Create a **Web
   application** client with the redirect URI `https://www.google.com`.
3. **Events:** create a topic, let Google publish to it, and add a pull
   subscription that does not expire:

   ```sh
   gcloud pubsub topics create nest-events
   gcloud pubsub topics add-iam-policy-binding nest-events \
     --member=group:sdm-publisher@googlegroups.com --role=roles/pubsub.publisher
   gcloud pubsub subscriptions create nest-backstage \
     --topic=nest-events --expiration-period=never
   ```

4. **Device Access:** in the
   [Device Access Console](https://console.nest.google.com/device-access/), signed
   in to the **personal account that owns the home**, create a project with the
   OAuth client ID, and enable events with the topic. The level "Sandbox" is
   enough. Google documents a one-time fee of US$5.
5. **Link the home:** open this with both IDs filled in, signed in to only that
   account. The `code` is in the address of the page that it ends on:

   ```
   https://nestservices.google.com/partnerconnections/<device access project ID>/auth?redirect_uri=https://www.google.com&access_type=offline&prompt=consent&client_id=<client ID>&response_type=code&scope=https://www.googleapis.com/auth/sdm.service
   ```

6. **Get the refresh token:** post the code to
   `https://www.googleapis.com/oauth2/v4/token` with the client ID and secret,
   `grant_type=authorization_code` and the same redirect URI. A code works once,
   and only for a few minutes.
7. **List the devices once.** Google's documentation says that events start then.

### "No access to partner"

This shows in step 5 when the Device Access project belongs to an account that is
not a member of the home. Here it was made with a Google Workspace account.
Making it again with the personal account solved it. The Cloud project, OAuth
client and topic could stay with the organization.

## Checked later

- The epic's limits and errors, against
  [Google's documentation](https://developers.google.com/nest/device-access/project/limits),
  on 2026-12-29. The limits are the same: 5 commands a minute and 100 an hour for
  a thermostat, 10 commands and 5 lists a minute for the account. For heating and
  cooling, it only says that cool has to be higher than heat. Also, some models
  refuse eco while they are off.

## Accepted without a recorded check

The issue and the epic were closed on 2026-12-30 without results for these being
recorded here. No issue tracks them. If something goes wrong, start with these:

- The sign-in still works after 8 days, so on 2027-01-05 or later.
- Device IDs stay the same after signing in again. If not, the thermostats become
  new entities.
- Commands for the target, mode and eco, and the smallest gap between heating and
  cooling.
- Events reach the production container, and how long they take from the
  thermostat.
- The backend's sign-in to Pub/Sub, with the key of a service account that has the
  role Pub/Sub Subscriber on the subscription. An organization's policies can
  forbid such keys.
- A temperature right after a new mode, or after turning eco off. Google may need
  some time in between.
