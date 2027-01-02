# [Backstage](https://backstage.io)

A Backstage app (new frontend and backend systems) plus the plugins it is
built from.

To start the app, run:

```sh
yarn install
yarn start
```

## Plugins

- **Glossary** (`/glossary`): the organisation's terms and acronyms, kept up
  to date through reviewed suggestions, and searchable. See
  [plugins/glossary](plugins/glossary/README.md),
  [plugins/glossary-backend](plugins/glossary-backend/README.md) and
  [plugins/search-backend-module-glossary](plugins/search-backend-module-glossary/README.md).
- **Pages** (`/pages`): wiki-style pages and pages attached to catalog
  entities, written in a rich text editor, with drafts and publishing,
  version history, sharing with users and groups, file uploads and search.
  Add groups to `pages.admins` in `app-config.yaml` to let them manage every
  page. See [plugins/pages](plugins/pages/README.md),
  [plugins/pages-backend](plugins/pages-backend/README.md),
  [plugins/pages-common](plugins/pages-common/README.md) and
  [plugins/search-backend-module-pages](plugins/search-backend-module-pages/README.md).
- **Cloud Resources**: vendor-agnostic cloud resource types (`account`,
  `network`, `bucket`, `database`, …) for catalog `Resource` entities, with
  cards and an account page to view them, and a catalog vendor filter. See
  [plugins/cloud-resources](plugins/cloud-resources/README.md), its
  [field reference](plugins/cloud-resources/docs/field-reference.md) and
  [plugins/catalog-backend-module-cloud-resources](plugins/catalog-backend-module-cloud-resources/README.md).
- **Entities from Cloud Storage**: adds the entities in the YAML files of Google
  Cloud Storage buckets to the catalog, and keeps them in sync. See
  [plugins/catalog-backend-module-gcs](plugins/catalog-backend-module-gcs/README.md),
  and [docs/bucket-catalog.md](docs/bucket-catalog.md) to set it up in production.
- **Company Calendar**: company events managed by calendar admins, with a
  calendar page and cards to show them elsewhere. Add users or groups to
  `calendar.admins` in `app-config.yaml` to let them manage events. See
  [plugins/calendar](plugins/calendar/README.md) and
  [plugins/calendar-backend](plugins/calendar-backend/README.md).
- **RSS feeds**: a news page and a home page widget that show RSS and Atom
  feeds. Add the feeds under `rss.feeds` in `app-config.yaml`; the backend
  fetches, sanitizes and caches them. See [plugins/rss](plugins/rss/README.md)
  and [plugins/rss-backend](plugins/rss-backend/README.md).
- **People**: those you know who can't sign in, in the catalog. Their pages
  have their birthday, phone numbers, social profiles and relationships, and
  the home page has the next birthdays. Only members of `people.readers` and `people.admins` can see them, and admins add and
  change them with a form, and search for their social profiles. See [docs/people.md](docs/people.md) for the guide,
  [plugins/contacts](plugins/contacts/README.md),
  [plugins/contacts-backend](plugins/contacts-backend/README.md) and the [field reference](plugins/contacts-common/README.md#fields).
- **Places** (`/floor-plan`): buildings, rooms and yards in the catalog, with floor plans of what is
  in them, in 2D and 3D, and where each thing is on its own page. See
  [plugins/places](plugins/places/README.md), which has a guide to adding your
  first building,
  [plugins/places-backend](plugins/places-backend/README.md) for choosing the room of a device on its page
  and keeping location and size in a database,
  [plugins/catalog-backend-module-places](plugins/catalog-backend-module-places/README.md),
  [plugins/places-react](plugins/places-react/README.md) for showing live data on
  the plans, and the [field reference](plugins/places-common/README.md#fields).
- **Maps**: a map from Google on the pages of buildings and people. It is off without a key, and
  people have a setting of their own. See [plugins/maps](plugins/maps/README.md), which has how to make one, and
  [plugins/maps-backend](plugins/maps-backend/README.md), which finds their coordinates for `/map`, a page
  with all of them on one map.
- **Storage**: a tab on the pages of S3 and Cloud Storage buckets to browse, download,
  upload and delete their objects, for those in `global.storage.admin`, and a card with
  their size and estimated cost for everyone. See
  [plugins/storage](plugins/storage/README.md), and
  [docs/storage-browser.md](docs/storage-browser.md) to set it up in production.
- **Media** (`/media`): audio, video and images in the catalog, with their files in
  a mounted folder or a bucket, which can be one that is in the catalog. Browse them by
  thumbnail, and play them on their pages. Each asset can say who may see it. Assets are
  YAML in the catalog, and can be edited on their pages. Storage admins can import files
  from the pages of buckets. Collections group assets, such as for an album or a project. See
  [docs/media](docs/media/index.md) to set it up, [plugins/media](plugins/media/README.md),
  and the [field reference](plugins/media-common/README.md#fields).
- **Smart home** (`/smart-home`): the devices of every vendor that uses the `Device` kind, by room, type,
  vendor or state. So far these are
  Philips Hue, Nest, Govee, TP-Link Kasa, Ring and UniFi Protect. What sensors measure, such as temperature and motion,
  is also on the floor plans of places, in 2D and 3D, for members of `smartHome.admins` and
  `smartHome.access.sensor.readers`. See
  [plugins/smart-home](plugins/smart-home/README.md),
  [plugins/hue-node](plugins/hue-node/README.md) to connect a Hue bridge,
  [plugins/nest-node](plugins/nest-node/README.md#connecting-an-account) for a guide from registering with
  Google to your thermostats,
  [plugins/kasa-node](plugins/kasa-node/README.md#connecting-your-devices) for one from connecting UniFi to
  switching your Kasa devices,
  [plugins/smart-home-backend-module-protect](plugins/smart-home-backend-module-protect/README.md#from-an-api-key-to-a-sensor-in-a-room)
  for one from an API key to a UniFi Protect sensor in its room, and
  [plugins/govee-node](plugins/govee-node/README.md) to connect a Govee account.
- **Ring** (`/ring`): what your Ring doorbells and cameras recorded, through Ring's
  official API. The smart home page has their snapshots and live video. Export recordings to a bucket or a NAS, and import
  them as media assets. `smartHome.access.camera` in `app-config.yaml` says who sees events and images,
  and `ring.admins` who may export. See [plugins/ring](plugins/ring/README.md), which has a
  guide from making an app at Ring to the first export.
- **Security** (`/security`): security policies, findings and CVEs for the
  applications and infrastructure in the catalog, in an overview and on a tab of
  their entity pages. Each CVE has a page with where you are affected. Frameworks show how
  their controls do. Members of `security.admins` edit policies and frameworks, or
  import them from a file. Owners request exemptions, and the admins decide about them.
  Scanners and CI jobs report what they find through the API. See
  [plugins/security](plugins/security/README.md), which has a guide from making a
  token to a finding on an entity page,
  [plugins/security-backend](plugins/security-backend/README.md) and
  [plugins/search-backend-module-security](plugins/search-backend-module-security/README.md).
- **Ubiquiti UniFi**: the sites, routers, switches and access points of your
  UniFi consoles in the catalog, with their live status and connected clients.
  Import clients into the catalog by pull request or directly, or associate
  entities with a site. See [plugins/ubiquiti](plugins/ubiquiti/README.md), which has a guide
  from connecting a console to the first import,
  [plugins/ubiquiti-backend](plugins/ubiquiti-backend/README.md) and
  [plugins/catalog-backend-module-ubiquiti](plugins/catalog-backend-module-ubiquiti/README.md).
- **DevTools** (`/devtools`): Backstage's own page with the backend's versions, config and
  scheduled tasks, and the catalog entities that failed to process or are pending. Only
  members of `devTools.admins` in `app-config.yaml` can see it. See the
  [permission policy](plugins/permission-backend-module-app-policy/README.md#rules).

The privacy policy (`/privacy`) and terms of service (`/terms`) are static HTML
in `packages/app/public`, so that they can be read without signing in. Update
them when the app starts to handle new kinds of data.

`packages/dev-backend` runs these plugins with example data and mock users, for
working on them without signing in through Google.

## Background jobs

[temporal](temporal/README.md) has a Docker Compose stack for
[Temporal](https://temporal.io) and a worker for jobs around Backstage: cloud
resource imports, and changes to an entity's repo as a pull request or a push.
An optional worker finds social profiles by username.

[plugins/temporal-node](plugins/temporal-node/README.md) gives backend plugins a
client for Temporal, and
[plugins/scaffolder-backend-module-temporal](plugins/scaffolder-backend-module-temporal/README.md)
lets software templates start workflows.
[plugins/scaffolder-temporal](plugins/scaffolder-temporal/README.md) lets users of
a template pick one from the catalog.
[plugins/temporal](plugins/temporal/README.md) and
[plugins/temporal-backend](plugins/temporal-backend/README.md) let users browse
Temporal in Backstage.

## Terraform

[terraform](terraform/README.md) manages cloud resources from their entity YAML in
the catalog. So far it covers buckets and identities, on Google Cloud
and AWS.

## Software templates

The templates under Create are in two places, and both are in `catalog.locations` in
`app-config.yaml`:

- [`templates/`](templates) in this repo, for those that belong with code here. So far those are two
  whose rules are those of Terraform modules:
  - [`new-bucket`](templates/new-bucket/template.yaml), for
    [Cloud Storage](terraform/modules/gcs-bucket/README.md) and
    [S3](terraform/modules/s3-bucket/README.md)
  - [`new-identity`](templates/new-identity/template.yaml), for
    [Google service accounts](terraform/modules/google-service-account/README.md) and
    [AWS IAM roles](terraform/modules/aws-iam-role/README.md). The Google project that
    holds them has to be `resource:default/google-identities` in the catalog.
- `templates/` in the [catalog repo](https://github.com/beverts312/catalog), for the others.

Each has a folder with a `template.yaml`. This repo is public, so keep the names of projects, buckets
and people out of the ones here.

Backstage reads them from `main`, about every 3 hours. Two templates can't have the same name: it keeps
the one that it knew first. When that one is removed, the other only appears once its file changes. So to
move a template, wait until the old one is gone from Backstage before you add the new one.

`newBucketTemplate.test.ts` and `newIdentityTemplate.test.ts` in `packages/backend/src` do dry runs,
which write the files but open no pull request. They compare them with the fixtures `new-bucket` in
`terraform/tests` and `terraform/aws/tests`, and `new-identity` in `terraform/google-identities/tests`
and `terraform/aws-identities/tests`, which Terraform's tests run through the modules.

## Documentation

[docs](docs/index.md) has guides to this repo. With the READMEs, they are published
to TechDocs in Backstage when they change on `main`. See
[docs/techdocs.md](docs/techdocs.md), also to add the docs of another project.

### npm packages

The plugins are published to npm and versioned separately from the app:

| Plugin                 | Packages                                                                                                                                                                                                                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Glossary               | `@beverts312/backstage-plugin-glossary`, `@beverts312/backstage-plugin-glossary-backend`, `@beverts312/backstage-plugin-glossary-common`, `@beverts312/backstage-plugin-search-backend-module-glossary`                                                                                                       |
| Pages                  | `@beverts312/backstage-plugin-pages`, `@beverts312/backstage-plugin-pages-backend`, `@beverts312/backstage-plugin-pages-common`                                                                                                                                                                               |
| Cloud Resources        | `@beverts312/backstage-plugin-cloud-resources`, `@beverts312/backstage-plugin-catalog-backend-module-cloud-resources`, `@beverts312/backstage-plugin-cloud-resources-common`                                                                                                                                  |
| Cloud Resources Import | `@beverts312/backstage-plugin-cloud-resources-import`, `@beverts312/backstage-plugin-cloud-resources-import-aws`, `@beverts312/backstage-plugin-cloud-resources-import-cli`, `@beverts312/backstage-plugin-cloud-resources-import-cloudflare`, `@beverts312/backstage-plugin-cloud-resources-import-google`   |
| Catalog Repo           | `@beverts312/backstage-plugin-catalog-repo-node`                                                                                                                                                                                                                                                              |
| Company Calendar       | `@beverts312/backstage-plugin-calendar`, `@beverts312/backstage-plugin-calendar-backend`, `@beverts312/backstage-plugin-calendar-common`                                                                                                                                                                      |
| People                 | `@beverts312/backstage-plugin-contacts`, `@beverts312/backstage-plugin-contacts-backend`, `@beverts312/backstage-plugin-catalog-backend-module-contacts`, `@beverts312/backstage-plugin-contacts-common`                                                                                                      |
| Cloud Storage          | `@beverts312/backstage-plugin-gcs-backend`, `@beverts312/backstage-plugin-gcs-node`, `@beverts312/backstage-plugin-catalog-backend-module-gcs`                                                                                                                                                                |
| Amazon S3              | `@beverts312/backstage-plugin-s3-backend`, `@beverts312/backstage-plugin-s3-node`                                                                                                                                                                                                                             |
| Security               | `@beverts312/backstage-plugin-security`, `@beverts312/backstage-plugin-security-backend`, `@beverts312/backstage-plugin-security-common`, `@beverts312/backstage-plugin-search-backend-module-security`                                                                                                       |
| Temporal               | `@beverts312/backstage-plugin-temporal`, `@beverts312/backstage-plugin-temporal-backend`, `@beverts312/backstage-plugin-temporal-common`, `@beverts312/backstage-plugin-temporal-node`, `@beverts312/backstage-plugin-scaffolder-backend-module-temporal`, `@beverts312/backstage-plugin-scaffolder-temporal` |
| RSS Feeds              | `@beverts312/backstage-plugin-rss`, `@beverts312/backstage-plugin-rss-backend`, `@beverts312/backstage-plugin-rss-common`                                                                                                                                                                                     |
| Philips Hue            | `@beverts312/backstage-plugin-smart-home-backend-module-hue`, `@beverts312/backstage-plugin-catalog-backend-module-hue`, `@beverts312/backstage-plugin-hue-node`                                                                                                                                              |
| Govee                  | `@beverts312/backstage-plugin-smart-home-backend-module-govee`, `@beverts312/backstage-plugin-catalog-backend-module-govee`, `@beverts312/backstage-plugin-govee-node`                                                                                                                                        |
| Nest                   | `@beverts312/backstage-plugin-smart-home-backend-module-nest`, `@beverts312/backstage-plugin-nest-node`, `@beverts312/backstage-plugin-catalog-backend-module-nest`                                                                                                                                           |
| Kasa                   | `@beverts312/backstage-plugin-smart-home-backend-module-kasa`, `@beverts312/backstage-plugin-kasa-node`                                                                                                                                                                                                       |
| Ring                   | `@beverts312/backstage-plugin-ring`, `@beverts312/backstage-plugin-ring-backend`, `@beverts312/backstage-plugin-ring-common`, `@beverts312/backstage-plugin-ring-node`, `@beverts312/backstage-plugin-catalog-backend-module-ring`, `@beverts312/backstage-plugin-smart-home-backend-module-ring`             |
| Live reload            | `@beverts312/backstage-plugin-live-reload-react`                                                                                                                                                                                                                                                              |
| Media                  | `@beverts312/backstage-plugin-media`, `@beverts312/backstage-plugin-catalog-backend-module-media`, `@beverts312/backstage-plugin-media-backend`, `@beverts312/backstage-plugin-media-common`, `@beverts312/backstage-plugin-media-node`, `@beverts312/backstage-plugin-media-react`                           |
| Storage                | `@beverts312/backstage-plugin-storage`, `@beverts312/backstage-plugin-storage-backend`, `@beverts312/backstage-plugin-storage-common`, `@beverts312/backstage-plugin-storage-node`, `@beverts312/backstage-plugin-storage-react`                                                                              |
| Places                 | `@beverts312/backstage-plugin-places`, `@beverts312/backstage-plugin-places-backend`, `@beverts312/backstage-plugin-catalog-backend-module-places`, `@beverts312/backstage-plugin-places-common`, `@beverts312/backstage-plugin-places-react`                                                                 |
| Smart home             | `@beverts312/backstage-plugin-smart-home`, `-backend`, `-common`, `-node`, `-react`, `@beverts312/backstage-plugin-catalog-backend-module-smart-home`                                                                                                                                                         |
| Ubiquiti UniFi         | `@beverts312/backstage-plugin-ubiquiti`, `@beverts312/backstage-plugin-ubiquiti-backend`, `@beverts312/backstage-plugin-ubiquiti-common`, `@beverts312/backstage-plugin-ubiquiti-node`, `@beverts312/backstage-plugin-catalog-backend-module-ubiquiti`                                                        |
| UniFi Protect          | `@beverts312/backstage-plugin-smart-home-backend-module-protect`, `@beverts312/backstage-plugin-protect-node`, `@beverts312/backstage-plugin-catalog-backend-module-protect`                                                                                                                                  |

The app (`packages/app`, `packages/backend`, `packages/dev-backend`) and
`plugins/permission-backend-module-app-policy` are private and never
published. The app uses the plugins from the workspace (`workspace:^`), not
from npm.

## Tests

```sh
yarn test       # unit tests
yarn test:e2e   # Playwright; starts the app and the dev backend as needed
```

On a pull request, CI runs only the unit tests of the packages that changed and
of those that depend on them. Run the same tests locally with
`yarn test --since origin/main`. On `main`, and when a pull request changes the
root `package.json`, the Yarn setup or `ci.yml`, CI runs all unit tests.

CI runs the e2e tests of the cloud-resources, contacts (people), maps, media, places, security, smart-home, temporal and ubiquiti plugins only on pull requests, and only when
files of that plugin, the workspace packages it needs or its fixtures change.
These are the `paths` in `.github/workflows/e2e-<plugin>.yml`: add to them when
a plugin gets another workspace dependency. Changes to shared files, such as
`yarn.lock` or `playwright.config.ts`, don't run them.

## Releasing plugins

Releases are managed with [Changesets](https://changesets.dev).

### Adding a changeset

Every PR that changes a published plugin needs a changeset. CI fails without
one. From the repo root, run:

```sh
yarn changeset
```

Pick the changed packages and the bump type (patch, minor or major), then
write a short summary for the changelog. Commit the generated file in
`.changeset/` with your PR.

If a PR touches a plugin but should not trigger a release, such as a test-only
or docs-only change, add an empty changeset instead:

```sh
yarn changeset --empty
```

Each plugin family in the table above is a fixed version group: all of its
packages always share one version, and bumping any of them bumps them all.
The plugin families are versioned independently of each other.

### How a release happens

The [Release workflow](.github/workflows/release.yml) runs on every push to
`main`:

1. When a PR with changesets merges to `main`, the workflow opens or updates a
   **chore: version packages** PR. That PR bumps versions, updates each
   package's `CHANGELOG.md` and removes the consumed changesets.
2. When that PR merges, the workflow builds the plugins, publishes the changed
   packages to npm (`yarn release`), pushes `<package>@<version>` tags and
   creates a GitHub release for each. If new changesets are pending, the run
   updates the version PR instead of publishing.

PRs opened with the workflow's `GITHUB_TOKEN` don't trigger other workflows,
so CI does not run on the version PR. It only changes versions and changelogs.

### Setup

- **npm trusted publishing:** the workflow publishes with a short-lived token
  from npm's [trusted publishing](https://docs.npmjs.com/trusted-publishers),
  so no npm token is stored in GitHub, and each release gets a provenance
  statement. For each published package on npmjs.com, open Settings →
  Trusted publishing → GitHub Actions and enter owner `beverts312`,
  repository `backstage-v2` and workflow `release.yml`, with no environment.
- **New packages:** npm only allows a trusted publisher on a package that
  already exists. Before a new package's first release, create it on npm with
  an empty placeholder version and add its trusted publisher:

  ```sh
  yarn init:npm            # shows which packages are missing
  yarn init:npm --publish  # creates them, asking for your npm passkey
  ```

  In the browser, choose to skip two-factor authentication for 5 minutes, so
  npm doesn't ask for every package. If it stops partway, run it again.

- **Workflow permissions:** under Settings → Actions → General, enable
  "Allow GitHub Actions to create and approve pull requests" so the workflow
  can open the version PR.
