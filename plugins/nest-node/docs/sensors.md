# Decision record: individual Nest Temperature Sensors

- **Date:** 2026-12-29
- **Issue:** [#328](https://github.com/beverts312/backstage-v2/issues/328), part
  of the [Nest epic](https://github.com/beverts312/backstage-v2/issues/326)
- **Setup:** documentation and the published code of other projects. **Nothing was
  tried on a real account**, so there are no recorded responses.
- **Status:** decided

## Decision: no-go

The plugins don't read individual sensors, and
[#334](https://github.com/beverts312/backstage-v2/issues/334) isn't built:

- No official route that a server can use gives them.
- The unofficial route that the epic had in mind signs in through `home.nest.com`,
  which goes away on January 25, 2027.
- The route that others are moving to needs a credential for much more than
  temperatures, and one developer reports that Google disabled their account.

A temperature in another room isn't worth risking the Google account for.

Trying the old route was skipped on purpose. It would have meant putting the
account's cookies in a script, for an API with four weeks to go.

## Official routes

| Route                       | Individual sensors | Why it doesn't help                                                                                                                                                                                                                                                    |
| --------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Smart Device Management     | No                 | [Google](https://developers.google.com/nest/device-access/supported-devices): "Temperature sensors are not supported in the Device Access program"                                                                                                                     |
| Google Home APIs            | Not confirmed      | [For apps on Android and iOS](https://developers.home.google.com/apis), and no server route was found. They have a [temperature sensor type](https://developers.home.google.com/apis/android/supported-device-types), but the pages read don't say if Nest's are in it |
| Matter, from the thermostat | None found         | Owners of the Learning Thermostat (4th gen) [see only a thermostat](https://community.home-assistant.io/t/nest-gen-4/791667) in other Matter apps                                                                                                                      |
| Matter, from the sensor     | No                 | [A review](https://9to5mac.com/2024/08/31/starling-home-hub-adds-deeper-homekit-support-for-new-4th-generation-nest-thermostat/) says that the sensor doesn't support Matter                                                                                           |

The Matter rows come from search extracts of those pages, not from Google.

## Unofficial routes

### The Nest web app's API

Used by [homebridge-nest](https://github.com/chrisjshull/homebridge-nest) and
[ha-nest-protect](https://github.com/iMicknl/ha-nest-protect). From their code and
docs:

- **A sensor gives** an ID, a temperature and a battery level. The thermostat's
  settings list the sensors that belong to it.
- **Matching it to the official API** would probably have to go by name or room, as no
  ID that both share was found.
- **Sign-in** takes the browser's Google cookies, or a master token, which "gives
  lasting access to your whole Google account, not just Nest".
- **The cookies last** from hours to as long as the session isn't used elsewhere.
- **It may end on January 25, 2027**, with the Nest app and `home.nest.com`. The
  maintainer of ha-nest-protect
  [says](https://github.com/iMicknl/ha-nest-protect/issues/718) that every way to sign
  in passes through that site, and that nobody can test before the date whether the
  API stays.

### The Google Home app's API ("Foyer")

[ha-nest-temps](https://github.com/godismyjudge95/ha-nest-temps) reads the sensors
this way, and
[homebridge-nest-accfactory](https://github.com/n0rt0nthec4t/homebridge-nest-accfactory)
has it in a beta.

- It doesn't need `home.nest.com`, so it may outlast it.
- Google only accepts a sign-in as its own Home app. ha-nest-temps stores a master
  token for that.
- **The account is at risk.** The developer of homebridge-nest-accfactory
  [reports](https://github.com/iMicknl/ha-nest-protect/issues/718) security alerts, and
  having their account disabled "a couple of times", while testing with master tokens.
  They now sign in another way.
- The backend runs in production and can be reached from the internet, which is a bad
  place for such a credential.

## Google's terms

The [terms for Device Access](https://developers.google.com/nest/device-access/tos)
cover only the official API. The unofficial routes have no terms that allow them, and
they work by posing as Google's own apps. Google's general terms couldn't be opened, so
this isn't a reading of what they forbid.

## What to do instead

- **The active sensor** is what a thermostat reports, so its room is covered. The API
  doesn't say which one it is.
- **Sensors of another make** can go in the
  [smart home plugin](../../smart-home-node/docs/sensors.md), if they have an official or local API.
  Google has said that the Learning Thermostat (4th gen) in the US and Canada will also
  [work with Matter sensors](https://www.matteralpha.com/news/you-ll-soon-be-able-to-use-your-matter-temperature-sensors-with-the-nest-learning-thermostat),
  so one sensor could serve both. Reading them here would need a Matter controller.
- **To only have them in the catalog**, write entities by hand, without a reading.

## When to look again

- Google adds temperature sensors to Device Access. Its
  [release notes](https://developers.google.com/nest/device-access/release-notes) would
  say so.
- Google offers the Home APIs to servers, with Nest's sensors.
