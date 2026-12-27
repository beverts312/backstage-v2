# dev-backend

A backend for working on the app's plugins locally and for e2e tests. It runs
the real catalog, permission policy, search, scaffolder, signals, glossary,
calendar and pages plugins, but signs in with mock tokens, so you can act as any user below without an identity
provider. **Never deploy it.**

```sh
yarn start   # in this directory; listens on http://localhost:7007
```

Then run `yarn start` in `plugins/glossary`, `plugins/calendar`, `plugins/pages`,
`plugins/rss`, `plugins/hue` or `plugins/cloud-resources` for that plugin's dev app, which lets you pick one of these users.

## Users

`examples/org.yaml` is loaded into the catalog:

| User                 | Groups                                                             | In the glossary                                 | In the calendar                                    | In pages                                                             | With Hue lights                           |
| -------------------- | ------------------------------------------------------------------ | ----------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------- |
| `user:default/admin` | `glossary-admins`, `calendar-admins`, `pages-admins`, `hue-admins` | an admin (`glossary.admins`)                    | an admin (`calendar.admins`), may manage any event | an admin (`pages.admins`), may do anything with any page             | an admin (`hue.admins`), may control them |
| `user:default/alice` | `sre`                                                              | owns the SRE terms, so may edit and review them | may only see events                                | owns the SRE pages and `status-page`'s, so may edit and publish them | may only see them                         |
| `user:default/bob`   | none                                                               | may only suggest changes                        | may only see events                                | reads public pages and those shared with him; may create his own     | may only see them                         |

`examples/catalog.yaml` adds the `developer-portal` and `payments` systems
and the `payments-api` and `status-page` components, which some example
events are about.

`examples/cloud-resources.yaml` adds 33 cloud resources for the cloud
resources plugin: every type, across `aws`, `google`, `cloudflare` and
`github`, with account hierarchies and references between them. A test
(`src/seed/cloudResources.test.ts`) runs them through the catalog processor.

`examples/places.yaml` adds a two-floor house with eight rooms, and things in
them, including lights on the fake Hue bridge below. A test
(`src/seed/places.test.ts`) checks that everything is where it can be.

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

Search uses the in-memory Lunr engine. Glossary terms and published pages are
indexed every 10 seconds, so new ones can be searched soon after they are
added or published.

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
`/catalog/default/resource/hue-light-000000000002`. The API is at `/api/hue`. This turns the plug on as the admin:

```sh
curl -X PATCH -H 'Authorization: Bearer mock-user-token:{"sub":"user:default/admin"}' \
  -H 'Content-Type: application/json' -d '{"on":true}' \
  http://localhost:7007/api/hue/bridges/home/resources/de000000-0000-4000-8000-000000000004
```

The `set-hue-lights` template sets lights, and `signal-with-hue` shows the result
of a template on one. MCP clients can set lights too, at
`/api/mcp-actions/v1`. This lists what they can use:

```sh
curl -H 'Authorization: Bearer mock-user-token:{"sub":"user:default/admin"}' \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc": "2.0", "id": 1, "method": "tools/list"}' \
  http://localhost:7007/api/mcp-actions/v1
```
