# @beverts312/backstage-plugin-contacts-backend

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
- Updated dependencies [[`dd06a2c`](https://github.com/beverts312/backstage-v2/commit/dd06a2c4d8c34a0f234bcb2e9df158592ec0960e), [`b54f726`](https://github.com/beverts312/backstage-v2/commit/b54f72621a04e21b77981781ca3ffa34feec034a), [`cdf0641`](https://github.com/beverts312/backstage-v2/commit/cdf064137478a9e7e6a56dfd8f61d62521217b4f)]:
  - @beverts312/backstage-plugin-contacts-common@0.2.0

## 0.1.0

### Minor Changes

- [#446](https://github.com/beverts312/backstage-v2/pull/446) [`3d95b1b`](https://github.com/beverts312/backstage-v2/commit/3d95b1b0d1e1a054abd21a64091240fe8bf29d60) Thanks [@beverts312](https://github.com/beverts312)! - Add, change and delete contacts with a form, which commits to the catalog repo in the new `contacts.catalogRepo`. This needs the new backend plugin, and `contacts.contact.write`. `catalog-repo-node` has functions to change one entity in a YAML file and keep the rest, such as `updateEntityInYaml`.

### Patch Changes

- [#470](https://github.com/beverts312/backstage-v2/pull/470) [`487f11e`](https://github.com/beverts312/backstage-v2/commit/487f11e0bb8b2d8a73d5dcf6dc0f1bda9bcd2925) Thanks [@beverts312](https://github.com/beverts312)! - `put` in `s3-node`, `gcs-node` and `media-node` has `ifMatch`, to only write over the version
  that you read, also for a stream. `catalog-repo-node` has `createBlobCache`.

- [#454](https://github.com/beverts312/backstage-v2/pull/454) [`aab5018`](https://github.com/beverts312/backstage-v2/commit/aab501822066cbd3d76f1a97c3587e1144eb2492) Thanks [@beverts312](https://github.com/beverts312)! - Edit media assets on their pages.

  - Editors can change the title, description, tags and system of an asset with **Edit** in its details card, and its admins and owner also the owner and access. The change is a commit to the repo with the asset's YAML. For YAML that Backstage can't write to, it says where that is.
  - `media.catalogRepo` is that repo.
  - `media-backend` serves `GET` and `PUT /details/<namespace>/<name>`, with an audit event `asset-update` for each change.
  - `catalog-repo-node` has `readGithubRepoFile` and `readGithubRepoConfig`, and `getEntityFromYaml` and `updateEntityInYaml` work without a ref for a file with one entity.

- Updated dependencies [[`487f11e`](https://github.com/beverts312/backstage-v2/commit/487f11e0bb8b2d8a73d5dcf6dc0f1bda9bcd2925), [`c97912e`](https://github.com/beverts312/backstage-v2/commit/c97912e87e210fbfe0ec66373034c1395231f448), [`fa643df`](https://github.com/beverts312/backstage-v2/commit/fa643df4f3ca8b3eba085d5fb9c40e7b38aa195e), [`3d95b1b`](https://github.com/beverts312/backstage-v2/commit/3d95b1b0d1e1a054abd21a64091240fe8bf29d60), [`289c4bb`](https://github.com/beverts312/backstage-v2/commit/289c4bb3441f87ba59c157ebda02f1eeb0885bcd), [`aab5018`](https://github.com/beverts312/backstage-v2/commit/aab501822066cbd3d76f1a97c3587e1144eb2492), [`592e165`](https://github.com/beverts312/backstage-v2/commit/592e1657d90b8e319953f66f29a7f8c701c00479), [`c36923f`](https://github.com/beverts312/backstage-v2/commit/c36923faa02262f9422e6e7b3aaa08b36fef8889), [`922796b`](https://github.com/beverts312/backstage-v2/commit/922796b93c65f6d3c2c5f5c553e82072ee55503a), [`8bcbdbe`](https://github.com/beverts312/backstage-v2/commit/8bcbdbe6f7e4b50d91378bf08ca8e88413ab0101)]:
  - @beverts312/backstage-plugin-catalog-repo-node@0.1.0
  - @beverts312/backstage-plugin-contacts-common@0.1.0
