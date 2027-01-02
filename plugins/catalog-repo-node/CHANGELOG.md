# @beverts312/backstage-plugin-catalog-repo-node

## 0.2.0

### Minor Changes

- [`468f557`](https://github.com/beverts312/backstage-v2/commit/468f557f824103feada0d3c21bd409e5e9d591ea) Thanks [@beverts312](https://github.com/beverts312)! - `getEntityRefsFromYaml` gives the refs of the entities in a YAML file.

## 0.1.1

### Patch Changes

- [#477](https://github.com/beverts312/backstage-v2/pull/477) [`c0f0a77`](https://github.com/beverts312/backstage-v2/commit/c0f0a77fcea0ec5bf27182e842d08e392765ead8) Thanks [@beverts312](https://github.com/beverts312)! - `updateEntityInYaml` no longer puts quotes around keys and values that are already in the file,
  such as the `y` of a position. `FakeGithub` can have large files.

## 0.1.0

### Minor Changes

- [#470](https://github.com/beverts312/backstage-v2/pull/470) [`487f11e`](https://github.com/beverts312/backstage-v2/commit/487f11e0bb8b2d8a73d5dcf6dc0f1bda9bcd2925) Thanks [@beverts312](https://github.com/beverts312)! - `put` in `s3-node`, `gcs-node` and `media-node` has `ifMatch`, to only write over the version
  that you read, also for a stream. `catalog-repo-node` has `createBlobCache`.

- [#215](https://github.com/beverts312/backstage-v2/pull/215) [`c97912e`](https://github.com/beverts312/backstage-v2/commit/c97912e87e210fbfe0ec66373034c1395231f448) Thanks [@beverts312](https://github.com/beverts312)! - Add `catalog-repo-node`, a node library to change the entity YAML in a catalog repo by pull request. `readGithubRepoFiles` reads the files through the GitHub API, `publishPullRequest` puts changes in a new or already open pull request, and `closePullRequest` closes it. `setEntityAnnotations` sets or removes annotations on one entity and leaves the rest of the file as it is. `createGithubClient` uses the credentials of Backstage's GitHub integration.

- [#446](https://github.com/beverts312/backstage-v2/pull/446) [`3d95b1b`](https://github.com/beverts312/backstage-v2/commit/3d95b1b0d1e1a054abd21a64091240fe8bf29d60) Thanks [@beverts312](https://github.com/beverts312)! - Add, change and delete contacts with a form, which commits to the catalog repo in the new `contacts.catalogRepo`. This needs the new backend plugin, and `contacts.contact.write`. `catalog-repo-node` has functions to change one entity in a YAML file and keep the rest, such as `updateEntityInYaml`.

- [#454](https://github.com/beverts312/backstage-v2/pull/454) [`aab5018`](https://github.com/beverts312/backstage-v2/commit/aab501822066cbd3d76f1a97c3587e1144eb2492) Thanks [@beverts312](https://github.com/beverts312)! - Edit media assets on their pages.

  - Editors can change the title, description, tags and system of an asset with **Edit** in its details card, and its admins and owner also the owner and access. The change is a commit to the repo with the asset's YAML. For YAML that Backstage can't write to, it says where that is.
  - `media.catalogRepo` is that repo.
  - `media-backend` serves `GET` and `PUT /details/<namespace>/<name>`, with an audit event `asset-update` for each change.
  - `catalog-repo-node` has `readGithubRepoFile` and `readGithubRepoConfig`, and `getEntityFromYaml` and `updateEntityInYaml` work without a ref for a file with one entity.

- [#240](https://github.com/beverts312/backstage-v2/pull/240) [`592e165`](https://github.com/beverts312/backstage-v2/commit/592e1657d90b8e319953f66f29a7f8c701c00479) Thanks [@beverts312](https://github.com/beverts312)! - Add a route to `ubiquiti-backend` that lists the clients connected to a site, and whether each is in the catalog or in an open pull request. Add `listOpenPullRequests` to `catalog-repo-node`.

- [#258](https://github.com/beverts312/backstage-v2/pull/258) [`922796b`](https://github.com/beverts312/backstage-v2/commit/922796b93c65f6d3c2c5f5c553e82072ee55503a) Thanks [@beverts312](https://github.com/beverts312)! - Import UniFi clients without a pull request, with the new permission `ubiquiti.client.import-direct`, and choose a system for each client. `catalog-repo-node` has `commitToBaseBranch` for this.

- [#221](https://github.com/beverts312/backstage-v2/pull/221) [`8bcbdbe`](https://github.com/beverts312/backstage-v2/commit/8bcbdbe6f7e4b50d91378bf08ca8e88413ab0101) Thanks [@beverts312](https://github.com/beverts312)! - Add the permissions to see and import clients and to associate entities with a site, and fakes for tests and local development: `FakeUnifiConsole` in `ubiquiti-node/testUtils` and `FakeGithub` in `catalog-repo-node/testUtils`.

### Patch Changes

- [#248](https://github.com/beverts312/backstage-v2/pull/248) [`c36923f`](https://github.com/beverts312/backstage-v2/commit/c36923faa02262f9422e6e7b3aaa08b36fef8889) Thanks [@beverts312](https://github.com/beverts312)! - Add a guide to `ubiquiti`, from connecting a console to importing its clients. `FakeGithub` can be read with a glob, as in a catalog location.
