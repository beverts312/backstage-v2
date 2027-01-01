# dev-backend

A backend for working on the app's plugins locally and for e2e tests. It runs
the real catalog, permission policy, search, scaffolder, signals, glossary,
calendar and pages plugins, but signs in with mock tokens, so you can act as any user below without an identity
provider. **Never deploy it.**

```sh
yarn start   # in this directory; listens on http://localhost:7007
```

Then run `yarn start` in `plugins/glossary`, `plugins/calendar`, `plugins/pages`,
`plugins/maps`, `plugins/media`, `plugins/rss`, `plugins/security`, `plugins/smart-home`, `plugins/storage`, `plugins/temporal`, `plugins/ubiquiti` or `plugins/cloud-resources` for that plugin's dev app, which lets you pick one of these users.
`plugins/places` has a dev app too, without users to pick.

## Users

`examples/org.yaml` is loaded into the catalog:

| User                 | Groups                                                                                                                                                                                                                | In the glossary                                 | In the calendar                                    | In pages                                                             | With UniFi networks                                            | With sensors                                        | With people                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------- |
| `user:default/admin` | `glossary-admins`, `calendar-admins`, `people-admins`, `pages-admins`, `places-admins`, `ring-admins`, `media-admins`, `security-admins`, `smart-home-admins`, `storage-admins`, `temporal-admins`, `ubiquiti-admins` | an admin (`glossary.admins`)                    | an admin (`calendar.admins`), may manage any event | an admin (`pages.admins`), may do anything with any page             | an admin (`ubiquiti.admins`), may also import and associate    | an admin (`smartHome.admins`), may see readings     | an admin (`people.admins`), may see and change them |
| `user:default/alice` | `sre`, `people-readers`, `smart-home-readers`, `temporal-readers`, `ubiquiti-readers`                                                                                                                                 | owns the SRE terms, so may edit and review them | may only see events                                | owns the SRE pages and `status-page`'s, so may edit and publish them | a reader (`ubiquiti.readers`), may see live status and clients | a reader (`smartHome.access`), may see readings     | a reader (`people.readers`), may see them           |
| `user:default/vera`  | `smart-home-readers`, `smart-home-viewers`                                                                                                                                                                            | may only suggest changes                        | may only see events                                | reads public pages and those shared with him; may create his own     | may only see what is in the catalog                            | a reader and viewer, may also see images of cameras | can't see that there are any                        |
| `user:default/bob`   | none                                                                                                                                                                                                                  | may only suggest changes                        | may only see events                                | reads public pages and those shared with him; may create his own     | may only see what is in the catalog                            | may only see what is in the catalog                 | can't see that there are any                        |

`examples/catalog.yaml` adds the `developer-portal`, `payments` and `storefront`
systems and their components, and the `status-page` component. Some example
events are about them, and most depend on some of the cloud resources.

`examples/cloud-resources.yaml` adds cloud resources for the cloud
resources plugin: every type, across `aws`, `google`, `cloudflare` and
`github`, with account hierarchies and references between them. A test
(`src/seed/cloudResources.test.ts`) runs them through the catalog processor.

`examples/cloud-import` shows what the
[cloud resources importer](../../plugins/cloud-resources-import/README.md)
makes: a config, and the files that it wrote for a made-up Google Cloud project
(`src/seed/cloudImportFixtures.ts`). Start at
`/catalog/default/resource/google-example-sandbox/resources`. The `uploads`
bucket has a system, description and comment that a person added, which imports
keep. A test (`src/seed/cloudImport.test.ts`) checks that importing again
changes nothing. After changing the fixtures, write the new files with:

```sh
UPDATE_CLOUD_IMPORT=1 yarn workspace dev-backend test cloudImport.test.ts
```

It fails that time, and shows what it changed.

The `storefront` system is there for the topology and diagrams: DNS, a CDN, a
bucket, a load balancer, services on a cluster and their data, in an account
and network of its own. Its network is peered with two others, in other
accounts. Start at `/catalog/default/system/storefront/diagram` or
`/catalog/default/resource/storefront-vpc/topology`.

`examples/places.yaml` is in the fake GitHub, so `admin` can change in which room something is, until
the backend restarts. It adds a two-floor house with eight rooms, and things in
them, including lights on the fake Hue bridge and of the fake Govee account below, and
thermostats of the fake Nest account, and the [fake sensors](#fake-sensors). It also adds
a cabin that nobody has measured, and a workshop with a height for only one of its
floors. Location and size are in the database, from `src/seed/placesData.ts`. Only the
workshop's are in the YAML, so `admin` can try the import on its floor plan. A test
(`src/seed/places.test.ts`) checks that everything is where it can be.

`examples/people.yaml` adds a few made-up people, whom only `admin` and `alice`
can see. Start at `/catalog/people/user/jane-example`. They are in the fake GitHub, so
`admin` can change them, until the backend restarts.

A user owns what they and their groups own, as with a real sign-in, so the
app's permission policy (`plugins/permission-backend-module-app-policy`)
decides as it would in production.

To call the API as a user, send a mock token:

```sh
curl -H 'Authorization: Bearer mock-user-token:{"sub":"user:default/alice"}' \
  http://localhost:7007/api/glossary/terms
```

Requests without a token are made as `user:default/mock`, who is in no group.

## Example data

On startup the glossary is seeded from `src/seed/glossaryData.ts`: SRE and
platform terms with acronyms, synonyms and related terms, created by the
admin, and three open change requests from Bob (an edit, a new term and a
deletion) for the review inbox. The database is in memory, so each start
begins from the same data.

The calendar is seeded from `src/seed/calendarData.ts`, with dates around
the day the backend starts: a monthly all-hands, yearly holidays, weekly
platform office hours with next week's cancelled and the following week's
moved to Thursday, a release, a training and an office closure in the next
two weeks, and a launch ten days ago. The calendar's categories (`holiday`,
`all-hands`, `release`, `training`) are set in `app-config.yaml`.

Pages are seeded from `src/seed/pagesData.ts`, created by Alice: an
engineering handbook with an onboarding checklist, an on-call guide and a
draft postmortem template; a runbook attached to the `status-page` component
(shown on its Pages tab); and a restricted planning page shared with the SRE
group, which Bob cannot see.

Security policies are seeded from `examples/security-policies.yaml`, in every
state, a made-up framework from `examples/security-frameworks.yaml`, reports of three fake scanners from `examples/security-scans.yaml`, and
exemptions from `examples/security-exemptions.yaml`.
See [Security](#security).

Search uses the in-memory Lunr engine. Glossary terms, published pages and security policies are
indexed every 10 seconds, so new ones can be searched soon after they are
added or published.

## Security

The example policies and reports have every result that a policy can have:

| Result        | Example                                                             |
| ------------- | ------------------------------------------------------------------- |
| pass          | `EX_DB_02` on `orders-db`, which failed 20 days ago                 |
| fail          | `EX_DB_01` on `orders-db`                                           |
| error         | `EX_SECRET_01` on `orders-db-password`, which couldn't be checked   |
| stale         | `EX_BUCKET_01` on `analytics-exports`, last checked 120 days ago    |
| not evaluated | `EX_REPO_01` on `payments-worker`, as no report has a result for it |
| exempt        | `EX_NET_01` on `bastion`, which ends in 12 days                     |

`EX_COST_01` is a draft, `EX_LOG_01` is disabled and `EX_OLD_01` is retired, each
with a result. `CVE-1900-0001` affects `payments-api` and `payments-worker`, and
one of the two scanners that found it calls it by its GHSA ID and says it is less
severe. See `/security/vulnerabilities/CVE-1900-0001`. The two components
share `orders-db`. None of these CVEs and packages exist.

There is an exemption in every state but "ended", as one can't be made with an end
that has passed. `CVE-1900-0001` is exempt on `payments-worker`, but not on
`payments-api`, so it still counts for the system that they are parts of. Alice's
request for `EX_CODE_01` on `status-page` waits for the admin.

The admin is in `security-admins`. Alice owns `status-page` and `payments-worker`,
but not the resources they depend on. Bob owns nothing.

Run `yarn start` in `plugins/security` to see all this at `/security`, and on the
entity pages, for example at `/catalog/default/system/payments/security`.

To try the import there as the admin, choose `examples/security-import.yaml`. It
adds a policy and a framework that uses it, whose control is then "not evaluated".
It skips the retired policy, and asks what to do with `EX_DB_01`, as that
was made here and not by an import.

To see how `payments-worker` does through the API, first as the admin and then as Alice, who can't
see the resources it depends on:

```sh
for user in admin alice; do
  curl -H "Authorization: Bearer mock-user-token:{\"sub\":\"user:default/$user\"}" \
    http://localhost:7007/api/security/applications/component/default/payments-worker/posture
done
```

To scan them all again, with the backend running:

```sh
yarn security:report                 # every scanner finds the same as before
yarn security:report deps            # only one of: cloud, repo, deps
yarn security:report repo --fixed    # finds nothing wrong, so findings are resolved
yarn security:report cloud --failed  # every scan fails, so nothing changes
```

Scanning with the cloud scanner also checks the stale example again. As the
database is in memory, restarting the backend brings back the first results.

For another backend, set `SECURITY_URL` to its URL and `SECURITY_TOKEN` to an
[access token](../../plugins/security-backend/README.md#access-tokens). It needs the
same entities and policies.

## Temporal

Unlike the other systems here, Temporal is a real server. To start it, a worker
and the templates below, see
[Try it](../../plugins/scaffolder-backend-module-temporal/README.md#try-it).
Nothing else here needs them.

To browse it, with the sample worker's runs and schedule, see
[temporal](../../plugins/temporal/README.md#development).

Its namespaces are at `/api/temporal/namespaces`. The admin is in
`temporal-admins` and Alice in `temporal-readers`, so Bob can't see them.

## Fake Hue bridge

A fake Philips Hue bridge runs at `/fixtures/hue`, and is the `home` bridge in
`app-config.yaml`. It has the lights described in
[hue-node](../../plugins/hue-node/README.md#without-a-bridge), and starts over
when the backend does. To change a light behind Backstage's back, as a wall
switch would, send it a command. This turns the plug on:

```sh
curl -X PUT -H 'hue-application-key: fake-application-key' \
  -d '{"on":{"on":true}}' \
  http://localhost:7007/fixtures/hue/clip/v2/resource/light/11000000-0000-4000-8000-000000000004
```

Everything on it is in the catalog, such as
`/catalog/default/device/hue-light-000000000002`. To control it, run `yarn start` in `plugins/smart-home` and
open `/smart-home?vendor=Philips+Hue`. This turns the plug on as the admin:

```sh
curl -X PATCH -H 'Authorization: Bearer mock-user-token:{"sub":"user:default/admin"}' \
  -H 'Content-Type: application/json' -d '{"switch":{"on":true}}' \
  http://localhost:7007/api/smart-home/devices/default/hue-light-000000000004
```

The `set-lights` template sets lights, and `signal-with-light` shows the result
of a template on one. MCP clients can set lights too, at
`/api/mcp-actions/v1`. This lists what they can use:

```sh
curl -H 'Authorization: Bearer mock-user-token:{"sub":"user:default/admin"}' \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc": "2.0", "id": 1, "method": "tools/list"}' \
  http://localhost:7007/api/mcp-actions/v1
```

## Fake Govee account

A fake of Govee's cloud runs at `/fixtures/govee`, and is the account in
`app-config.yaml`. It has the lights described in
[govee-node](../../plugins/govee-node/README.md#without-an-account), and starts
over when the backend does. The lights are in
the catalog, such as `/catalog/default/device/govee-light-aabbccddeeff0001`. To control them, run
`yarn start` in `plugins/smart-home` and open `/smart-home?vendor=Govee`. The `set-lights` template, at
`/create` there, sets several lights at once, of any vendor that uses the smart home plugin. This
dims the TV backlight as the admin:

```sh
curl -X PATCH -H 'Authorization: Bearer mock-user-token:{"sub":"user:default/admin"}' \
  -H 'Content-Type: application/json' -d '{"light":{"brightness":20}}' \
  http://localhost:7007/api/smart-home/devices/default/govee-light-aabbccddeeff0001
```

This turns the hallway light on, as the Govee Home app would:

```sh
curl -H 'Govee-API-Key: fake-api-key' \
  -d '{"requestId":"1","payload":{"sku":"H6000","device":"AA:BB:CC:DD:EE:FF:00:03","capability":{"type":"devices.capabilities.on_off","instance":"powerSwitch","value":1}}}' \
  http://localhost:7007/fixtures/govee/router/api/v1/device/control
```

## Fake Kasa devices

Fake TP-Link Kasa devices are clients of the Cabin site of the
[fake UniFi console](#fake-unifi-console-and-github), and entities in `examples/kasa.yaml`. They
are described in [kasa-node](../../plugins/kasa-node/README.md#without-devices), and
start over when the backend does.

To see and switch them, run `yarn start` in `plugins/smart-home` and open `/smart-home?vendor=Kasa`, or one, such as
`/catalog/default/device/example-kasa-strip`. The `set-switches` template, at `/create`
there, switches several at once. This turns on the coffee machine as
the admin:

```sh
curl -X PATCH -H 'Authorization: Bearer mock-user-token:{"sub":"user:default/admin"}' \
  -H 'Content-Type: application/json' -d '{"switch":{"on":true}}' \
  http://localhost:7007/api/smart-home/devices/default/example-kasa-plug
```

This turns on the second outlet of the strip, as if at the strip itself. The
others are `plug`, `switch`, `dimmer` and `offline`:

```sh
curl -X PATCH -H 'Content-Type: application/json' -d '{"on":true,"outlet":2}' \
  http://localhost:7007/fixtures/kasa/strip
```

It also takes `brightness`, for the dimmer, and `online`, which is as if the device
was plugged in or out.

MCP clients can switch them too. This is what one would send to turn on the desk lamp:

```sh
curl -H 'Authorization: Bearer mock-user-token:{"sub":"user:default/admin"}' \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"smart-home.set-state","arguments":{"targets":["example-kasa-strip"],"switch":{"outlet":2,"on":true}}}}' \
  http://localhost:7007/api/mcp-actions/v1
```

## Fake Nest account

A fake of Google's APIs for Nest runs at `/fixtures/nest`, and is the account in
`app-config.yaml`. It has the thermostats described in
[nest-node](../../plugins/nest-node/README.md#without-an-account), and starts over
when the backend does.

Its thermostats are in the catalog, such as
`/catalog/default/device/nest-thermostat-b543f3bea8c8`. To control
them, run `yarn start` in `plugins/smart-home` and open `/smart-home?vendor=Nest`. The
`set-thermostats` template, at `/create` there, sets several at once. This sets the one upstairs to 21.5 °C, as the admin:

```sh
curl -X PATCH -H 'Authorization: Bearer mock-user-token:{"sub":"user:default/admin"}' \
  -H 'Content-Type: application/json' -d '{"thermostat":{"heatCelsius":21.5}}' \
  http://localhost:7007/api/smart-home/devices/default/nest-thermostat-b543f3bea8c8
```

MCP clients can set it too. This is what one would send for the same:

```sh
curl -H 'Authorization: Bearer mock-user-token:{"sub":"user:default/admin"}' \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"smart-home.set-state","arguments":{"targets":["nest-thermostat-b543f3bea8c8"],"thermostat":{"temperature":21.5,"unit":"celsius"}}}}' \
  http://localhost:7007/api/mcp-actions/v1
```

This lists its devices, as Google would:

```sh
curl -H 'Authorization: Bearer fake-access-token' \
  http://localhost:7007/fixtures/nest/v1/enterprises/fake-project/devices
```

## Fake geocoder

A fake of Google's Geocoding API runs at `/fixtures/geocoding`, for the
[maps plugin](../../plugins/maps/README.md). It only finds the addresses of the example places and
people (`src/seed/geocodingFixtures.ts`), which are at every precision, and not that of the
workshop. To see them, run `yarn start` in `plugins/maps` and open `/map`. `bob` only sees the
buildings there.

If you change an address in the examples, change it there too, which a test checks.

## Fake Ring

A fake of Ring's APIs runs at `/fixtures/ring`, and is the one in `app-config.yaml`. Its account
is linked from the start, and has the doorbell, cameras and events described in
[ring-node](../../plugins/ring-node/README.md#without-an-account). It starts over when the
backend does. Its devices are in the catalog, such as
`/catalog/default/device/ring-doorbell-b980a7b36897`. `admin` is in `ring.admins`, and `alice` may see events, as
`smart-home-readers` are in `smartHome.access.camera.readers`.

`admin` can also export recordings, by default to `resource:default/analytics-exports`. Buckets are in
memory.

This presses the doorbell. Its recording is there after 10 seconds, or as many as `seconds` says:

```sh
curl -H 'Content-Type: application/json' -d '{"type":"ding"}' \
  http://localhost:7007/fixtures/ring/trigger/ava1.ring.device.FAKE-Doorbell
```

With `{"type":"motion"}`, the room of the device has motion on the floor plan for a minute.

There is no live video: **Watch live** says after 25 seconds that it could not connect.

Open `http://localhost:7007/fixtures/ring/link` in the browser to link the account as if the app
was just added at Ring: it sends a code to the backend, and opens `/ring/link` in the app. This
removes the app at Ring:

```sh
curl -X POST http://localhost:7007/fixtures/ring/unlink
```

`{"type":"motion","detection":"person"}` is motion, which every device but the one that is
offline can have. `detection` can also be `vehicle`, `animal` or `other`.

This lists the events of the doorbell, as Ring would:

```sh
curl -H 'Authorization: Bearer fake-access-token-1' -H 'Hardware_Id: test' \
  http://localhost:7007/fixtures/ring/v1/history/devices/ava1.ring.device.FAKE-Doorbell/events
```

## Fake sensors

The smart home plugin has fake sensors, whose readings change every five seconds. They
are in the places of `examples/places.yaml`:

| Sensor                       | ID            | Where             | Measures                                                   |
| ---------------------------- | ------------- | ----------------- | ---------------------------------------------------------- |
| `living-room-sensor`         | `all`         | Living room       | temperature, humidity, light and motion                    |
| `living-room-climate-sensor` | `climate`     | Living room       | temperature and humidity                                   |
| `kitchen-motion-sensor`      | `motion`      | Kitchen           | motion                                                     |
| `front-door-sensor`          | `contact`     | Hall              | whether the door is open, which only changes if you set it |
| `water-leak-sensor`          | `leak`        | Hall              | water leaks, also only if you set them                     |
| `office-sensor`              | `stale`       | Office            | temperature and humidity, 3 days ago                       |
| `bedroom-sensor`             | `unreachable` | Bedroom           | temperature and humidity, until it lost its connection     |
| `back-yard-sensor`           | `back-yard`   | Back yard         | temperature, humidity, light and motion                    |
| `front-yard-sensor`          | `front-yard`  | Front yard        | motion                                                     |
| `porch-sensor`               | `porch`       | The cabin's porch | temperature, light and whether its door is open            |

The thermostats of the [fake Nest account](#fake-nest-account) are sensors too, in the
living room and the bedroom. The other rooms have none. The admin and Alice may see readings, and Bob may not.
To see their readings, run `yarn start` in `plugins/smart-home` and open one, such as
`/catalog/default/device/living-room-sensor`. The API is at `/api/smart-home`:

```sh
curl -H 'Authorization: Bearer mock-user-token:{"sub":"user:default/alice"}' \
  http://localhost:7007/api/smart-home/devices/default/living-room-sensor
```

To set what a sensor measures, or make it unreachable, use its ID. It then stops
changing by itself, until the backend starts again:

```sh
curl -X PATCH -H 'Content-Type: application/json' \
  -d '{"temperature":30,"motion":true}' \
  http://localhost:7007/fixtures/sensors/all
```

## Fake smart home devices

The smart home plugin has the [fake Hue bridge](#fake-hue-bridge), [Nest account](#fake-nest-account), [Kasa devices](#fake-kasa-devices) [Govee account](#fake-govee-account), [Ring account](#fake-ring) and [sensors](#fake-sensors). For
what these don't have, there are fake devices of two made-up vendors, Example and Sample. They are in
`examples/smart-home.yaml`, most of them in the example cabin:

| Device                 | ID                     | Has                                                       |
| ---------------------- | ---------------------- | --------------------------------------------------------- |
| `example-lamp`         | `example/lamp`         | brightness, color and white                               |
| `example-strip`        | `example/strip`        | two outlets, of which the router's is protected           |
| `example-thermostat`   | `example/thermostat`   | heating and cooling, with readings                        |
| `example-doorbell`     | `example/doorbell`     | a camera with a snapshot and no live video, and motion    |
| `example-bridge`       | `example/bridge`       | nothing but whether it is online                          |
| `sample-heater-plug`   | `sample/heater-plug`   | a switch, but it is offline                               |
| `sample-string-lights` | `sample/string-lights` | a light whose state isn't known                           |
| `sample-reading-light` | `sample/reading-light` | a light in no room, whose vendor says which it is         |
| `sample-fan`           | `sample/fan`           | a switch in no room, whose vendor has another name for it |

The admin may see and control all of them. Alice may also see sensors and the events of cameras, and Bob
only lights, switches and thermostats.

To change one as if at the wall, or make it unreachable:

```sh
curl -X PATCH -H 'Content-Type: application/json' -d '{"light":{"on":false}}' \
  http://localhost:7007/fixtures/smart-home/example/lamp
curl -X PATCH -H 'Content-Type: application/json' -d '{"reachable":false}' \
  http://localhost:7007/fixtures/smart-home/example/lamp
```

## Example bucket

The catalog also reads a Cloud Storage bucket, through the
[Google Cloud Storage module](../../plugins/catalog-backend-module-gcs/README.md).
The bucket `example-catalog` is in memory, so it needs no Google account, and nothing
here can reach a real one. It has the files in `examples/bucket`:

| File                    | Provider | What it shows                                                                      |
| ----------------------- | -------- | ---------------------------------------------------------------------------------- |
| `shop/gift-cards.yaml`  | `shop`   | Two entities in one file, such as `/catalog/default/system/gift-cards`             |
| `shop/not-allowed.yaml` | `shop`   | A user, which is left out as the provider doesn't allow users                      |
| `drafts/loyalty.yaml`   | `drafts` | A system beside a broken file, `/catalog/default/system/loyalty`                   |
| `drafts/broken.yaml`    | `drafts` | An entity with no name. Nothing from `drafts` is removed until it is fixed or gone |

The backend's log says what is wrong with the second and the last. Files can be
listed, read, changed and deleted, and the catalog follows within about 15 seconds:

```sh
curl http://localhost:7007/fixtures/gcs/example-catalog
curl http://localhost:7007/fixtures/gcs/example-catalog/shop/gift-cards.yaml > gift-cards.yaml
# Edit it, then:
curl -T gift-cards.yaml http://localhost:7007/fixtures/gcs/example-catalog/shop/gift-cards.yaml
curl -X DELETE http://localhost:7007/fixtures/gcs/example-catalog/shop/gift-cards.yaml
```

If a folder has no files left, its entities stay, as that is more likely a mistake
than meant. The bucket starts over when the backend does.

## Example objects

The buckets of the cloud resources have an **Objects** tab for Ada, who is in
`global.storage.admin`. They are in memory. `prod-assets` (S3) and `analytics-exports`
(Cloud Storage) have some files, and the others are empty. Changes last until the backend
starts again. See [plugins/storage](../../plugins/storage/README.md).

The file system `studio-nas-media` has the tab too, with the files in `examples/media/nas`. It can
only be read.

## Example media

`examples/media.yaml` has media assets for the [media plugin](../../plugins/media/README.md).
Run `yarn start` there, and open `/media`. Their files are in `examples/media`, and
are served from three stores: the folder `nas`, and the in-memory buckets `s3` and
`gcs`. Signed URLs for the buckets work as real ones do, but lead to
`/fixtures/signed-s3` and `/fixtures/signed-gcs`.

The bucket `storefront-media` of `examples/cloud-resources.yaml` is a store too, with
`spec.media`. `src/seed/storageFixtures.ts` puts the files of `summer-banner` there.
It is also the default entity bucket, so the YAML of imported assets goes there. To import one,
open `/catalog/default/resource/prod-assets/objects?folder=images/` as Ada.

The bucket `storefront-shoots` has settings of its own: metadata isn't extracted by itself, thumbnails go to the
folder `previews` of `storefront-media`, and proxies to `prod-assets`.

> **Imports start workflows in the Temporal on this machine**, if one listens on `localhost:7233`, also if it is
> the one that your real Backstage uses. Its media worker then asks that Backstage for the files, which doesn't
> have them, so those runs fail. To avoid that, run with another `temporal.connections`, or with
> `automatic: false` in `media.workflows`. The e2e tests have a connection that leads nowhere.

| Asset              | What it shows                                                       |
| ------------------ | ------------------------------------------------------------------- |
| `fractal-zoom`     | A video with captions, a proxy in the folder and the original in S3 |
| `game-of-life`     | A video in Cloud Storage                                            |
| `chimes`           | Audio with a cover                                                  |
| `sunset`           | An image                                                            |
| `summer-banner`    | An image in a bucket that is in the catalog                         |
| `lost-tape`        | A file that isn't in its store                                      |
| `corrupt-video`    | A video and a thumbnail that can't be read                          |
| `old-tape`         | A format that no browser plays, to download                         |
| `planning-session` | Restricted: Alice owns it, through the group `sre`                  |
| `launch-jingle`    | Restricted: Alice may edit it                                       |
| `launch-poster`    | Restricted: Alice may only view it                                  |
| `bobs-demo`        | Restricted: only Bob, who owns it, may see it                       |

Everyone may see the others. Ada, a media admin, may see and manage them all.

There are two collections. `house-pictures` is for everyone, and has `sunset`, `chimes` and
`planning-session`, so Bob sees only the first two. `launch-material` is restricted: Alice may view it, and Bob may not see it.

`sunset` and `planning-session` are related to the place `example-house`, and `sunset` to Alice
too, so they are on the pages of those.

Three have a [location](../../plugins/media-common/README.md#location): `sunset`, which was corrected by hand,
`planning-session` and `summer-banner`. To see them on a map, run `yarn start` in `plugins/maps`, and open
`/map?type=media` or the tab **Map** of `house-pictures`. Without a [key](../../plugins/maps/README.md#development),
these only have lists.

The fake GitHub has a file for each in the folder `media`, so that they can be edited on
their pages. They start over when the backend does.

To see what happens when a signed URL expires, set `media.signedUrls.ttl` to
`{ seconds: 15 }`. `scripts/make-example-media.sh` makes the files, with ffmpeg.

## Fake UniFi console and GitHub

These are for the Ubiquiti plugins
([#203](https://github.com/beverts312/backstage-v2/issues/203)). The console's
sites and devices are in the catalog, such as
`/catalog/default/resource/ubiquiti-site-home-default`. For their live
status, and to import clients, run `yarn start` in `plugins/ubiquiti`.

The console runs at `/fixtures/unifi`, and is the `home` console in
`app-config.yaml`. It has what is described in
[ubiquiti-node](../../plugins/ubiquiti-node/README.md#without-a-console):

```sh
curl -H 'X-API-KEY: fake-api-key' \
  http://localhost:7007/fixtures/unifi/proxy/network/integration/v1/sites/51000000-0000-4000-8000-000000000001/clients
```

It also runs UniFi Protect, with the devices described in
[protect-node](../../plugins/protect-node/README.md#without-a-console). Their readings
and motion change every five seconds. They are on
the smart home page, in the catalog, such as `/catalog/default/device/protect-camera-0000000000000000000000c1`, and in rooms
of the example house. This opens the back door. The other names are in `FAKE_PROTECT`:

```sh
curl -X PATCH -H 'Content-Type: application/json' -d '{"open":true}' \
  http://localhost:7007/fixtures/protect/doorSensor
```

It also takes `motion`, `leak`, `temperature`, `humidity`, `light` and `online`. A device
that was changed no longer changes by itself, until the backend starts again.

GitHub runs at `/fixtures/github`, and is the only one in
`integrations.github`, so nothing here can open a real pull request. It has one
repo, `https://github.example/example/catalog`, with
`examples/catalog-repo.yaml` as `entities/home.yaml`, and
`examples/ubiquiti-associations.yaml`, which associates the NAS with the home
site. These are for trying to associate more:

| Entity                                      | Has a file in the repo | Client on the console |
| ------------------------------------------- | ---------------------- | --------------------- |
| `resource:default/media-player`             | yes                    | Media player          |
| `resource:default/doorbell`                 | yes                    | Doorbell              |
| `device:default/hue-bridge-home` (from Hue) | no                     | Hue Bridge            |

A pull request's link shows what it changes. To merge number 100:

```sh
curl -X PUT -H 'Authorization: Bearer fake-token' \
  http://localhost:7007/fixtures/github/repos/example/catalog/pulls/100/merge
```

An import that was merged is in the catalog within a few minutes. Both start over
when the backend does.
