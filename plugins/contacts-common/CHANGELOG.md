# @beverts312/backstage-plugin-contacts-common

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

- [`b4648fe`](https://github.com/beverts312/backstage-v2/commit/b4648fef5208f161b50e805e290b0962d6514a13) Thanks [@beverts312](https://github.com/beverts312)! - Several people can get the same relationship at once: select them in the list, and choose what they are to whom. The backend has `POST /relationships` for it, and `PeopleApi` has `addRelationships`.

- [`a12914a`](https://github.com/beverts312/backstage-v2/commit/a12914ad03a21837dca20029ca95d7e3893ff4d1) Thanks [@beverts312](https://github.com/beverts312)! - **Add relationships** has a field for what a service provider does, and `POST /relationships` takes it as `service`. Someone who already has the relationship keeps what it says, now also for the other person.

- [`990d13b`](https://github.com/beverts312/backstage-v2/commit/990d13bbc70811b289aa823812fa84f603424318) Thanks [@beverts312](https://github.com/beverts312)! - There is a new kind of entity, `Company`. Users have `spec.companies`, with when they were at each, and a colleague has `details`, with the companies where they worked together, how and when. The form has both, and a company's page shows who works or worked there. `PUT /people/{name}` and the others that take the fields of a person now require `companies`.

- [`fb35f0f`](https://github.com/beverts312/backstage-v2/commit/fb35f0fb6f3033a70721b5facd40ea3cdc514804) Thanks [@beverts312](https://github.com/beverts312)! - A friend can have how they met, as `met`, and through whom, as `metThrough`. The form and the card of relationships have both. The relationship graph connects friends who met through someone through that one.

- [`5695c5a`](https://github.com/beverts312/backstage-v2/commit/5695c5a1a6071529532fd4c01dbaebd7626f25fa) Thanks [@beverts312](https://github.com/beverts312)! - People can be in a Google Cloud Storage bucket instead of a GitHub repo. Set `people.catalogBucket` instead of `people.catalogRepo`, and add a provider for the bucket in `catalog.providers.gcs`. Answers to changes have `isChanged`, as those in a bucket have no `commitUrl`. Update the three packages together.

- [`468f557`](https://github.com/beverts312/backstage-v2/commit/468f557f824103feada0d3c21bd409e5e9d591ea) Thanks [@beverts312](https://github.com/beverts312)! - People who are there twice can be merged, with **Merge duplicates** on `/people` or **Merge** on the page of a person. It suggests who may be the same. `POST /api/people/people/{name}/merge` gives one the fields of both, deletes the other one, and moves the relationships that others have with them, in one commit. It needs `people.person.write`. Update the three packages together.

- [`9498391`](https://github.com/beverts312/backstage-v2/commit/9498391985f70b33728607706dcb2713eeb2033e) Thanks [@beverts312](https://github.com/beverts312)! - Relationships can have a `start`, and those with a spouse also an `end`. Both are a year, a month or a day. The form and the card have them, and a spouse with an end is a former spouse.

- [`9498391`](https://github.com/beverts312/backstage-v2/commit/9498391985f70b33728607706dcb2713eeb2033e) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: There is a new type of relationship, `cousin`, and `partner` is gone. Change each `type: partner` to another one, such as `spouse`, before you update, as people who still have it are not valid.

- [`eaa1ecc`](https://github.com/beverts312/backstage-v2/commit/eaa1eccb7e24246cb2e346d0e569dcdf19487365) Thanks [@beverts312](https://github.com/beverts312)! - There are two new types of relationships, `service-provider` and its other side, `client`, for a plumber, tattoo artist and so on. Both can have what the service provider does, as `service`. Update the four packages together.

## 0.2.0

### Minor Changes

- [#595](https://github.com/beverts312/backstage-v2/pull/595) [`dd06a2c`](https://github.com/beverts312/backstage-v2/commit/dd06a2c4d8c34a0f234bcb2e9df158592ec0960e) Thanks [@beverts312](https://github.com/beverts312)! - Find the social profiles of a contact from their page. **Find profiles** searches social sites for the usernames
  you choose, and you pick which results to add. It needs the permission `contacts.profiles.search`, a connection in
  `temporal.connections` and the Sherlock worker. Without those, the button says why it is off.

  `ContactsApi` has new methods for this, so other implementations of it need them too.

### Patch Changes

- [`b54f726`](https://github.com/beverts312/backstage-v2/commit/b54f72621a04e21b77981781ca3ffa34feec034a) Thanks [@beverts312](https://github.com/beverts312)! - Link to the new guide to contacts, which also says how to remove someone completely.

- [`cdf0641`](https://github.com/beverts312/backstage-v2/commit/cdf064137478a9e7e6a56dfd8f61d62521217b4f) Thanks [@beverts312](https://github.com/beverts312)! - **Find profiles** also suggests usernames from the contact's name, such as `jane.example` and `jexample`, and can
  select all the results at once. A contact can have up to 500 social profiles, instead of 100.

## 0.1.0

### Minor Changes

- [#419](https://github.com/beverts312/backstage-v2/pull/419) [`fa643df`](https://github.com/beverts312/backstage-v2/commit/fa643df4f3ca8b3eba085d5fb9c40e7b38aa195e) Thanks [@beverts312](https://github.com/beverts312)! - Add the contacts frontend plugin, with cards for the details, social profiles and
  relationships of people on their catalog page.

- [#446](https://github.com/beverts312/backstage-v2/pull/446) [`3d95b1b`](https://github.com/beverts312/backstage-v2/commit/3d95b1b0d1e1a054abd21a64091240fe8bf29d60) Thanks [@beverts312](https://github.com/beverts312)! - Add, change and delete contacts with a form, which commits to the catalog repo in the new `contacts.catalogRepo`. This needs the new backend plugin, and `contacts.contact.write`. `catalog-repo-node` has functions to change one entity in a YAML file and keep the rest, such as `updateEntityInYaml`.

- [#416](https://github.com/beverts312/backstage-v2/pull/416) [`289c4bb`](https://github.com/beverts312/backstage-v2/commit/289c4bb3441f87ba59c157ebda02f1eeb0885bcd) Thanks [@beverts312](https://github.com/beverts312)! - Add contacts: people in the catalog who can't sign in, with a birthday, location,
  company, title, phone numbers and relationships. The catalog module checks them and
  relates them to each other.
