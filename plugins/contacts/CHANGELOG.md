# @beverts312/backstage-plugin-contacts

## 0.2.0

### Minor Changes

- [#595](https://github.com/beverts312/backstage-v2/pull/595) [`dd06a2c`](https://github.com/beverts312/backstage-v2/commit/dd06a2c4d8c34a0f234bcb2e9df158592ec0960e) Thanks [@beverts312](https://github.com/beverts312)! - Find the social profiles of a contact from their page. **Find profiles** searches social sites for the usernames
  you choose, and you pick which results to add. It needs the permission `contacts.profiles.search`, a connection in
  `temporal.connections` and the Sherlock worker. Without those, the button says why it is off.

  `ContactsApi` has new methods for this, so other implementations of it need them too.

- [`cdf0641`](https://github.com/beverts312/backstage-v2/commit/cdf064137478a9e7e6a56dfd8f61d62521217b4f) Thanks [@beverts312](https://github.com/beverts312)! - **Find profiles** also suggests usernames from the contact's name, such as `jane.example` and `jexample`, and can
  select all the results at once. A contact can have up to 500 social profiles, instead of 100.

### Patch Changes

- [`b54f726`](https://github.com/beverts312/backstage-v2/commit/b54f72621a04e21b77981781ca3ffa34feec034a) Thanks [@beverts312](https://github.com/beverts312)! - Link to the new guide to contacts, which also says how to remove someone completely.
- Updated dependencies [[`dd06a2c`](https://github.com/beverts312/backstage-v2/commit/dd06a2c4d8c34a0f234bcb2e9df158592ec0960e), [`b54f726`](https://github.com/beverts312/backstage-v2/commit/b54f72621a04e21b77981781ca3ffa34feec034a), [`cdf0641`](https://github.com/beverts312/backstage-v2/commit/cdf064137478a9e7e6a56dfd8f61d62521217b4f)]:
  - @beverts312/backstage-plugin-contacts-common@0.2.0

## 0.1.0

### Minor Changes

- [#449](https://github.com/beverts312/backstage-v2/pull/449) [`ed7fb6c`](https://github.com/beverts312/backstage-v2/commit/ed7fb6c7f3c6943d4cdd0ae68f1d71f5e41f7d3d) Thanks [@beverts312](https://github.com/beverts312)! - Add the home page widget `ContactsUpcomingBirthdays`, with the next birthdays of the people that the user may see.

- [#419](https://github.com/beverts312/backstage-v2/pull/419) [`fa643df`](https://github.com/beverts312/backstage-v2/commit/fa643df4f3ca8b3eba085d5fb9c40e7b38aa195e) Thanks [@beverts312](https://github.com/beverts312)! - Add the contacts frontend plugin, with cards for the details, social profiles and
  relationships of people on their catalog page.

- [#446](https://github.com/beverts312/backstage-v2/pull/446) [`3d95b1b`](https://github.com/beverts312/backstage-v2/commit/3d95b1b0d1e1a054abd21a64091240fe8bf29d60) Thanks [@beverts312](https://github.com/beverts312)! - Add, change and delete contacts with a form, which commits to the catalog repo in the new `contacts.catalogRepo`. This needs the new backend plugin, and `contacts.contact.write`. `catalog-repo-node` has functions to change one entity in a YAML file and keep the rest, such as `updateEntityInYaml`.

### Patch Changes

- Updated dependencies [[`fa643df`](https://github.com/beverts312/backstage-v2/commit/fa643df4f3ca8b3eba085d5fb9c40e7b38aa195e), [`3d95b1b`](https://github.com/beverts312/backstage-v2/commit/3d95b1b0d1e1a054abd21a64091240fe8bf29d60), [`289c4bb`](https://github.com/beverts312/backstage-v2/commit/289c4bb3441f87ba59c157ebda02f1eeb0885bcd)]:
  - @beverts312/backstage-plugin-contacts-common@0.1.0
