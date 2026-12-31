# cloud-resources-import

The core of the cloud resources importer. The importer discovers resources in
cloud vendors and writes them as `Resource` entity YAML, one file per resource,
to a Git repository that the catalog reads. People add owners, systems and
other metadata to those files, and later imports keep their edits.

This package has no cloud SDKs. It holds what the providers, the CLI and the
backend plugin share:

- the `CloudProvider` interface that each vendor's provider implements
- the importer config and its schema
- entity names and how they stay stable
- the mapping registry: which fields the importer owns for each vendor and type
- building entities from discovered resources
- running the providers, and the plan of what to change in the entity repo
- reading the entity repo and publishing a plan as a pull request on GitHub

See the epic, [#165](https://github.com/beverts312/backstage-v2/issues/165),
for the packages that build on it. To run an import, use the
[CLI](../cloud-resources-import-cli/README.md).
[Discovery and credentials](docs/discovery-and-credentials.md) says why each
vendor is read the way it is, and lists the access each one needs.

## Config

The CLI reads the config from `cloud-import.yaml`; the backend plugin will read
the same shape from app-config. Check it with `parseImportConfig`, which fills
in defaults and throws an `ImportConfigError` that lists every problem.

```yaml
name: prod-clouds # lower case and dashes; goes in the source annotation
repo:
  owner: beverts312
  name: catalog
  branch: main # default
  path: cloud-resources # default; the folder the files live under
defaults:
  owner: group:default/platform # required
  namespace: default # default
  lifecycle: production
mapping: # tags that set fields people own, on new files only
  owner: { tag: team, prefix: 'group:default/' }
  environment: { tag: env, values: { prod: production } }
  system: { tag: system }
exclude: # for every source; each rule's fields must all match
  - tags: { backstage-import: 'false' }
  - { type: bucket, name: '*-logs' }
deletion:
  maxDeletePercent: 25 # default
sources:
  - vendor: cloudflare
    accounts: ['abc123'] # provider options; the provider checks them
    types: [dns-zone, bucket] # default: every type that isn't opt-in
```

## Providers

A provider discovers one vendor's resources:

```ts
import { CloudProvider } from '@beverts312/backstage-plugin-cloud-resources-import';

export const exampleProvider: CloudProvider = {
  vendor: 'example',
  mappings: [
    { vendor: 'example', type: 'bucket', managedFields: ['versioning'] },
  ],
  async scopes(source) {
    return [{ id: 'account-1' }];
  },
  async *discover(source, scope, { logger, signal }) {
    yield {
      vendor: 'example',
      type: 'bucket',
      externalId: 'bucket-1',
      name: 'orders',
      accountAlias: 'prod',
      account: { externalId: 'account-1' },
      spec: { versioning: true },
      references: { encryptionKey: { externalId: 'key-1' } },
      tags: { team: 'orders' },
    };
  },
};
```

- **References are vendor ids.** A provider writes `{ externalId }`, and the
  importer turns it into the target's entity name once every resource has
  one. A reference to a resource that wasn't found is left out and reported.
- **Managed fields.** Each mapping lists the spec fields the importer owns
  for that vendor and type, on top of `type`, `vendor`, `externalId`,
  `account` and `region`. A provider that returns any other field is a bug,
  and `buildEntity` throws a `MappingError`.
- **Scopes.** `scopes` lists what a source covers (for example account and
  region), and `discover` runs once per scope. A scope that throws is
  reported, and nothing in it is deleted.
- **Opt-in types** (`optIn: true`) are imported only when a source lists them
  in `types`.
- **Newer types.** Mappings for types that the installed
  `cloud-resources-common` doesn't know are skipped with a warning.

## Running an import

```ts
import {
  discoverResources,
  formatPlan,
  parseImportConfig,
  planImport,
  readRepoFiles,
  applyPlanToDirectory,
} from '@beverts312/backstage-plugin-cloud-resources-import';

const config = parseImportConfig(rawConfig);
const discovery = await discoverResources({ config, providers, logger });
const files = await readRepoFiles(checkoutDir, config.repo.path);
const plan = planImport({ config, discovery, files });
console.log(formatPlan(plan));
await applyPlanToDirectory(plan, checkoutDir);
```

`discoverResources` runs each source through its provider, one scope at a
time. A scope that fails is recorded and the run carries on. Excluded
resources, and types the source doesn't cover, are dropped.

`planImport` compares what was found with the files under `repo.path`. The
plan is plain JSON: the files to create, update and delete (with the field
changes of each update), and the failed scopes, kept files, skipped resources
and warnings. `formatPlan` turns it into text, and `summarizePlan` counts
changes by vendor and type.

### New and changed resources

- A **new resource** gets a file at
  `<path>/<vendor>/<account>/<type>/<name>.yaml`, with its owner, system,
  environment and lifecycle from the tag mapping and defaults.
- On a **re-import**, only the managed fields of a file are set or removed.
  Every other field, the key order and comments stay as they are, and the
  file's path and entity name never change. With nothing changed in the
  cloud, the plan is empty.
- When a resource's **type changes** (for example a Cloud Run service moving
  from `function` to `container-service`), `spec.type` is changed in place,
  and the fields the old type's mapping wrote are removed.
- Files written by hand, files another config imported, files marked
  `import: ignore` and files with more than one entity are never changed.
  Their entity names are still taken, and references to them resolve.
- A file that isn't valid YAML stops the run (`RepoParseError`), so the
  importer never creates a second file for a resource it can't see.

### DNS records

`planImport` sets the `targets` of `A`, `AAAA` and `CNAME` records
(`dns-record`) by comparing the host names in their `values` with the `dnsName`,
`endpoint` and `domains` of other resources. It looks at what the run found and
at the entities under `repo.path`, so a Cloudflare record can point at an AWS
load balancer that another config imported. IP addresses, and host names that
more than one resource has, aren't matched. Providers must have `targets` in the
`managedFields` of `dns-record`.

A record's name for exclude rules is its domain and type, so
`{ type: dns-record, name: '_* CNAME' }` leaves out certificate validation
records.

### Deletions

A file this config created is deleted when its resource wasn't found, except:

- when any scope of its vendor failed: nothing of that vendor is deleted
- when its type wasn't discovered, for example because the source lists
  `types`
- when its vendor has no source in the config
- when it's marked `import: ignore`

If a run would delete more than `deletion.maxDeletePercent` of a vendor's
files, `planImport` throws a `MassDeletionError`. Pass
`allowMassDelete: true` when that's expected.

## Publishing to GitHub

```ts
import {
  formatPlanMarkdown,
  publishPlan,
  readGithubRepoFiles,
} from '@beverts312/backstage-plugin-cloud-resources-import';
import { Octokit } from '@octokit/rest';

const client = new Octokit({ auth: process.env.GITHUB_TOKEN });
const { files, sha } = await readGithubRepoFiles({ client, repo: config.repo });
const plan = planImport({ config, discovery, files });
const result = await publishPlan({ client, config, plan, baseSha: sha });
// { status: 'created' | 'updated' | 'unchanged' | 'closed' | 'nothing-to-do', … }
```

`client` can be any Octokit (or anything with Octokit's `request` method), so
the CLI can use a token and the backend plugin can use Backstage's GitHub
integration (including GitHub Apps).

- **One PR per config.** The branch `cloud-import/<name>` is reset each run to
  one commit on top of the base branch, made with the Git Data API (no `git`
  needed). The open PR from that branch is updated, or a new one is opened.
- **No churn.** When the branch already holds exactly this change on the
  same base, it isn't touched, so reviews and CI aren't restarted.
- **Empty plans** close the open PR with a comment and delete the branch.
- **The PR body** (`formatPlanMarkdown`) has the totals, a table by vendor
  and type, the deletions, type changes and failed scopes, and the full plan
  in a collapsed block, kept under GitHub's size limit.
- Pass the `sha` from `readGithubRepoFiles` as `baseSha`, so the commit is
  based on the same files the plan was made from.
- A token needs `contents: write` and `pull-requests: write` on the entity
  repo.

## Entity names

A resource is identified by its vendor and `externalId`, never by its file or
entity name. A new resource is named `<account alias>-<name>` (accounts:
`<vendor>-<name>`), in lower case with dashes. A name longer than 63
characters gets a short hash of the vendor id. A name that is already taken
gets the type added (`prod-orders-queue`), and a hash if that is taken too.
Once a file exists its name is kept, even when the resource is renamed in the
cloud, so references people add don't break.

## Annotations

| Annotation                                       | Meaning                                                                |
| ------------------------------------------------ | ---------------------------------------------------------------------- |
| `cloud-resources.beverts312.io/managed-by`       | `importer` on files the importer created. Only these are ever deleted. |
| `cloud-resources.beverts312.io/source`           | The `name` of the config that imported the file.                       |
| `cloud-resources.beverts312.io/import`           | Set to `ignore` to freeze a file: it is never updated or deleted.      |
| `cloud-resources.beverts312.io/unmanaged-fields` | Comma-separated managed fields that a person has taken over.           |
