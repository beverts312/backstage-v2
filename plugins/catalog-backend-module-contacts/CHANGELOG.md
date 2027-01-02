# @beverts312/backstage-plugin-catalog-backend-module-contacts

## 0.3.0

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

- [`990d13b`](https://github.com/beverts312/backstage-v2/commit/990d13bbc70811b289aa823812fa84f603424318) Thanks [@beverts312](https://github.com/beverts312)! - There is a new kind of entity, `Company`. Users have `spec.companies`, with when they were at each, and a colleague has `details`, with the companies where they worked together, how and when. The form has both, and a company's page shows who works or worked there. `PUT /people/{name}` and the others that take the fields of a person now require `companies`.

- [`9498391`](https://github.com/beverts312/backstage-v2/commit/9498391985f70b33728607706dcb2713eeb2033e) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: There is a new type of relationship, `cousin`, and `partner` is gone. Change each `type: partner` to another one, such as `spouse`, before you update, as people who still have it are not valid.

- [`eaa1ecc`](https://github.com/beverts312/backstage-v2/commit/eaa1eccb7e24246cb2e346d0e569dcdf19487365) Thanks [@beverts312](https://github.com/beverts312)! - There are two new types of relationships, `service-provider` and its other side, `client`, for a plumber, tattoo artist and so on. Both can have what the service provider does, as `service`. Update the four packages together.

### Patch Changes

- Updated dependencies [[`3ea4168`](https://github.com/beverts312/backstage-v2/commit/3ea4168be6e3edce385b1ed4c2426610023eb665), [`b4648fe`](https://github.com/beverts312/backstage-v2/commit/b4648fef5208f161b50e805e290b0962d6514a13), [`a12914a`](https://github.com/beverts312/backstage-v2/commit/a12914ad03a21837dca20029ca95d7e3893ff4d1), [`990d13b`](https://github.com/beverts312/backstage-v2/commit/990d13bbc70811b289aa823812fa84f603424318), [`fb35f0f`](https://github.com/beverts312/backstage-v2/commit/fb35f0fb6f3033a70721b5facd40ea3cdc514804), [`5695c5a`](https://github.com/beverts312/backstage-v2/commit/5695c5a1a6071529532fd4c01dbaebd7626f25fa), [`468f557`](https://github.com/beverts312/backstage-v2/commit/468f557f824103feada0d3c21bd409e5e9d591ea), [`9498391`](https://github.com/beverts312/backstage-v2/commit/9498391985f70b33728607706dcb2713eeb2033e), [`9498391`](https://github.com/beverts312/backstage-v2/commit/9498391985f70b33728607706dcb2713eeb2033e), [`eaa1ecc`](https://github.com/beverts312/backstage-v2/commit/eaa1eccb7e24246cb2e346d0e569dcdf19487365)]:
  - @beverts312/backstage-plugin-contacts-common@0.3.0

## 0.2.0

### Patch Changes

- [`b54f726`](https://github.com/beverts312/backstage-v2/commit/b54f72621a04e21b77981781ca3ffa34feec034a) Thanks [@beverts312](https://github.com/beverts312)! - Link to the new guide to contacts, which also says how to remove someone completely.
- Updated dependencies [[`dd06a2c`](https://github.com/beverts312/backstage-v2/commit/dd06a2c4d8c34a0f234bcb2e9df158592ec0960e), [`b54f726`](https://github.com/beverts312/backstage-v2/commit/b54f72621a04e21b77981781ca3ffa34feec034a), [`cdf0641`](https://github.com/beverts312/backstage-v2/commit/cdf064137478a9e7e6a56dfd8f61d62521217b4f)]:
  - @beverts312/backstage-plugin-contacts-common@0.2.0

## 0.1.0

### Minor Changes

- [#416](https://github.com/beverts312/backstage-v2/pull/416) [`289c4bb`](https://github.com/beverts312/backstage-v2/commit/289c4bb3441f87ba59c157ebda02f1eeb0885bcd) Thanks [@beverts312](https://github.com/beverts312)! - Add contacts: people in the catalog who can't sign in, with a birthday, location,
  company, title, phone numbers and relationships. The catalog module checks them and
  relates them to each other.

### Patch Changes

- Updated dependencies [[`fa643df`](https://github.com/beverts312/backstage-v2/commit/fa643df4f3ca8b3eba085d5fb9c40e7b38aa195e), [`3d95b1b`](https://github.com/beverts312/backstage-v2/commit/3d95b1b0d1e1a054abd21a64091240fe8bf29d60), [`289c4bb`](https://github.com/beverts312/backstage-v2/commit/289c4bb3441f87ba59c157ebda02f1eeb0885bcd)]:
  - @beverts312/backstage-plugin-contacts-common@0.1.0
