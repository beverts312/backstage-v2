# @beverts312/backstage-plugin-contacts-common

## 0.1.0

### Minor Changes

- [#419](https://github.com/beverts312/backstage-v2/pull/419) [`fa643df`](https://github.com/beverts312/backstage-v2/commit/fa643df4f3ca8b3eba085d5fb9c40e7b38aa195e) Thanks [@beverts312](https://github.com/beverts312)! - Add the contacts frontend plugin, with cards for the details, social profiles and
  relationships of people on their catalog page.

- [#446](https://github.com/beverts312/backstage-v2/pull/446) [`3d95b1b`](https://github.com/beverts312/backstage-v2/commit/3d95b1b0d1e1a054abd21a64091240fe8bf29d60) Thanks [@beverts312](https://github.com/beverts312)! - Add, change and delete contacts with a form, which commits to the catalog repo in the new `contacts.catalogRepo`. This needs the new backend plugin, and `contacts.contact.write`. `catalog-repo-node` has functions to change one entity in a YAML file and keep the rest, such as `updateEntityInYaml`.

- [#416](https://github.com/beverts312/backstage-v2/pull/416) [`289c4bb`](https://github.com/beverts312/backstage-v2/commit/289c4bb3441f87ba59c157ebda02f1eeb0885bcd) Thanks [@beverts312](https://github.com/beverts312)! - Add contacts: people in the catalog who can't sign in, with a birthday, location,
  company, title, phone numbers and relationships. The catalog module checks them and
  relates them to each other.
