# @beverts312/backstage-plugin-maps-backend

## 0.2.0

### Minor Changes

- [#632](https://github.com/beverts312/backstage-v2/pull/632) [`3ea4168`](https://github.com/beverts312/backstage-v2/commit/3ea4168be6e3edce385b1ed4c2426610023eb665) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: Contacts are called people now. The npm packages keep their names, and everything else has the new one. To update, change these together:

  - **Permission policy, first:** hide the namespace `people` like `contacts`, and keep hiding `contacts` until nothing is left in it. Otherwise everyone who can sign in can see them.
  - **Files of the catalog:** move them from the folder `contacts` to `people`, and change `metadata.namespace` from `contacts` to `people`, also in refs such as `user:contacts/jane-example`.
  - **Config:** `contacts` is `people`, and `maps.contacts` is `maps.people`. Also change the folder in `catalog.locations`.
  - **Permissions:** `contacts.contact.write` is `people.person.write`, and `contacts.profiles.search` is `people.profiles.search`.
  - **Extensions:** the plugin ID is `people`, as in `page:people` and `entity-card:people/details`. The page is at `/people`, and the home page widget is `PeopleUpcomingBirthdays`.
  - **API:** `/api/contacts/contacts` is `/api/people/people`. The maps API has the type `person` instead of `contact`.
  - **Relations:** `contactParent` is `personParent`, and likewise for the others.
  - **Audit events:** `contact-create` is `person-create`, and likewise for the others.
  - **Exports:** `Contact` is `Person` in their names, and `contacts` is `people`, such as `isPerson` and `peopleApiRef`. What were `getPerson`, `Person` and `PersonResult` are `getPersonSpec`, `PersonSpec` and `PersonSpecResult`.

  Earlier searches for profiles don't show on the pages of people any more.

- [`86dcf39`](https://github.com/beverts312/backstage-v2/commit/86dcf39a4c2a9cf8067c59d37aa742e7c1076352) Thanks [@beverts312](https://github.com/beverts312)! - The page at `/map` tells addresses that couldn't be looked up, such as if Google refuses the key, from those that Google doesn't find, and has an alert about them. Locations have `lookupFailed` for that.

- [#646](https://github.com/beverts312/backstage-v2/pull/646) [`6f9321a`](https://github.com/beverts312/backstage-v2/commit/6f9321ade47cdba89c1b879d7245c036e2a33be4) Thanks [@beverts312](https://github.com/beverts312)! - The frame with Google's map can show thousands of media assets: those that are close together share a marker with their number, which splits when you zoom in or choose it. Places and people look as before.

- [#646](https://github.com/beverts312/backstage-v2/pull/646) [`6f9321a`](https://github.com/beverts312/backstage-v2/commit/6f9321ade47cdba89c1b879d7245c036e2a33be4) Thanks [@beverts312](https://github.com/beverts312)! - `GET /api/maps/media` lists the media assets with a location that the user may see, and with `relatedTo` only those of a collection or another entity. It is empty unless `maps.media.enabled` is on.

### Patch Changes

- Updated dependencies [[`3ea4168`](https://github.com/beverts312/backstage-v2/commit/3ea4168be6e3edce385b1ed4c2426610023eb665), [`3ea4168`](https://github.com/beverts312/backstage-v2/commit/3ea4168be6e3edce385b1ed4c2426610023eb665), [`86dcf39`](https://github.com/beverts312/backstage-v2/commit/86dcf39a4c2a9cf8067c59d37aa742e7c1076352), [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb), [`6f9321a`](https://github.com/beverts312/backstage-v2/commit/6f9321ade47cdba89c1b879d7245c036e2a33be4), [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb), [`9350ad0`](https://github.com/beverts312/backstage-v2/commit/9350ad0cf1f3c775f16dfa2e9d16b8decbaaffdb)]:
  - @beverts312/backstage-plugin-media-common@0.6.0
  - @beverts312/backstage-plugin-maps-common@0.2.0

## 0.1.0

### Minor Changes

- [`291f662`](https://github.com/beverts312/backstage-v2/commit/291f662e0311d280552f88e5256db8f252d3ea1f) Thanks [@beverts312](https://github.com/beverts312)! - Add a backend that finds where buildings and contacts are with Google's Geocoding API, and caches it for less than 30 days.

- [`7b8145d`](https://github.com/beverts312/backstage-v2/commit/7b8145d1d49921cb29775f9541d72cd706cfb886) Thanks [@beverts312](https://github.com/beverts312)! - Add a page with every building and contact on one map and in a list. It is off by default. Google's script runs in a sandboxed frame, so the app's content security policy doesn't have to allow it.

### Patch Changes

- [`48fc581`](https://github.com/beverts312/backstage-v2/commit/48fc581f5ca3be876ad2ff7672c41f67f9b075b3) Thanks [@beverts312](https://github.com/beverts312)! - Add `maps.geocoding.apiUrl`, for a fake geocoder, and explain how to get a first map and fix a wrong match.
- Updated dependencies [[`291f662`](https://github.com/beverts312/backstage-v2/commit/291f662e0311d280552f88e5256db8f252d3ea1f)]:
  - @beverts312/backstage-plugin-maps-common@0.1.0
