# @beverts312/backstage-plugin-maps-common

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

- [#645](https://github.com/beverts312/backstage-v2/pull/645) [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb) Thanks [@beverts312](https://github.com/beverts312)! - The pages of media assets can have a map of where they were recorded. Turn it on with `maps.media.enabled`, which is off by default, as it sends the coordinates to Google when someone opens the page of an asset.

- [#646](https://github.com/beverts312/backstage-v2/pull/646) [`6f9321a`](https://github.com/beverts312/backstage-v2/commit/6f9321ade47cdba89c1b879d7245c036e2a33be4) Thanks [@beverts312](https://github.com/beverts312)! - `GET /api/maps/media` lists the media assets with a location that the user may see, and with `relatedTo` only those of a collection or another entity. It is empty unless `maps.media.enabled` is on.

### Patch Changes

- Updated dependencies [[`3ea4168`](https://github.com/beverts312/backstage-v2/commit/3ea4168be6e3edce385b1ed4c2426610023eb665), [`3ea4168`](https://github.com/beverts312/backstage-v2/commit/3ea4168be6e3edce385b1ed4c2426610023eb665), [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb), [`9350ad0`](https://github.com/beverts312/backstage-v2/commit/9350ad0cf1f3c775f16dfa2e9d16b8decbaaffdb), [`b4648fe`](https://github.com/beverts312/backstage-v2/commit/b4648fef5208f161b50e805e290b0962d6514a13), [`a12914a`](https://github.com/beverts312/backstage-v2/commit/a12914ad03a21837dca20029ca95d7e3893ff4d1), [`990d13b`](https://github.com/beverts312/backstage-v2/commit/990d13bbc70811b289aa823812fa84f603424318), [`fb35f0f`](https://github.com/beverts312/backstage-v2/commit/fb35f0fb6f3033a70721b5facd40ea3cdc514804), [`5695c5a`](https://github.com/beverts312/backstage-v2/commit/5695c5a1a6071529532fd4c01dbaebd7626f25fa), [`468f557`](https://github.com/beverts312/backstage-v2/commit/468f557f824103feada0d3c21bd409e5e9d591ea), [`9498391`](https://github.com/beverts312/backstage-v2/commit/9498391985f70b33728607706dcb2713eeb2033e), [`9498391`](https://github.com/beverts312/backstage-v2/commit/9498391985f70b33728607706dcb2713eeb2033e), [`eaa1ecc`](https://github.com/beverts312/backstage-v2/commit/eaa1eccb7e24246cb2e346d0e569dcdf19487365), [`d3a83b0`](https://github.com/beverts312/backstage-v2/commit/d3a83b035f334bcab4c597416e17a5c5d01ef933)]:
  - @beverts312/backstage-plugin-media-common@0.6.0
  - @beverts312/backstage-plugin-contacts-common@0.3.0
  - @beverts312/backstage-plugin-places-common@0.6.0

## 0.1.0

### Minor Changes

- [`291f662`](https://github.com/beverts312/backstage-v2/commit/291f662e0311d280552f88e5256db8f252d3ea1f) Thanks [@beverts312](https://github.com/beverts312)! - Add a backend that finds where buildings and contacts are with Google's Geocoding API, and caches it for less than 30 days.

### Patch Changes

- Updated dependencies [[`dd06a2c`](https://github.com/beverts312/backstage-v2/commit/dd06a2c4d8c34a0f234bcb2e9df158592ec0960e), [`b54f726`](https://github.com/beverts312/backstage-v2/commit/b54f72621a04e21b77981781ca3ffa34feec034a), [`cdf0641`](https://github.com/beverts312/backstage-v2/commit/cdf064137478a9e7e6a56dfd8f61d62521217b4f), [`5d03940`](https://github.com/beverts312/backstage-v2/commit/5d039405af026adedb863eaf145e8560d40495a1)]:
  - @beverts312/backstage-plugin-contacts-common@0.2.0
  - @beverts312/backstage-plugin-places-common@0.5.0
