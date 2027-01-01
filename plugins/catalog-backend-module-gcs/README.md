# catalog-backend-module-gcs

Adds the entities in YAML files in Google Cloud Storage buckets to the Backstage
catalog, and keeps them in sync.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-gcs'));
```

The backend needs to read the bucket. Give a service account
`roles/storage.objectViewer` on it, and use its key as `gcs.credentials`, or
Application Default Credentials.

## Configuration

Each entry of `catalog.providers.gcs` is a provider with its own settings.
Several can use the same bucket. Its bucket has to be in `gcs.buckets` too, which
is what the backend may use at all. The
[gcs-node README](../gcs-node/README.md#configuration) explains that, and the
credentials.

```yaml
gcs:
  buckets:
    - name: acme-catalog

catalog:
  providers:
    gcs:
      platform: # any ID
        bucket: acme-catalog
        pattern: 'platform/**/*.{yaml,yml}'
        allow: [Component, System, API]
        schedule:
          frequency: { minutes: 10 }
          timeout: { minutes: 3 }
      databases:
        bucket: acme-catalog
        pattern: 'databases/*.yaml'
        allow:
          - kind: Resource
            spec.type: database
```

| Setting    | Default                                                                                 |
| ---------- | --------------------------------------------------------------------------------------- |
| `bucket`   | Required                                                                                |
| `pattern`  | `**/*.{yaml,yml}`, relative to the bucket's `prefix` in `gcs.buckets`                   |
| `allow`    | `Component`, `System`, `API` and `Resource`. Only this counts here, not `catalog.rules` |
| `schedule` | Every 10 minutes, with a timeout of 3                                                   |

A bad config stops the backend from starting.

**Whoever can write to the bucket can change these entities.** Think twice before
allowing `User` or `Group`, as those decide who can sign in and what they may do,
or `Template`. `Location` is refused, as it could add entities from outside the
bucket.

### Text from other files

The catalog itself resolves placeholders such as `$text: ./openapi.yaml`, not this
module. For files in a bucket they need `integrations.googleGcs`, which has its own
credentials and isn't limited to `gcs.buckets`. Without it, put the text in the
entity's file.

## When entities change

Files are read at startup, on the schedule, and right after another plugin in this
backend changed one and [said so](../gcs-node/README.md#using-it), as
[the people plugin](../contacts-backend/README.md) does. The refresh button on an entity
doesn't read its file again.

| What happens                                           | Result                                                                                                                              |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| A file is deleted, or no longer matches                | Its entities are removed                                                                                                            |
| The bucket or a file can't be read                     | Nothing changes, and the next scan tries again                                                                                      |
| A file has an invalid entity or YAML, or is over 5 MiB | The whole file keeps its last good version. The rest is updated                                                                     |
| A file is already broken when the backend starts       | Entities are added and updated, but none is removed until the file is fixed or deleted                                              |
| `allow` doesn't have an entity                         | It is left out. The rest of its file is used                                                                                        |
| Two files have the same entity                         | The first by name is used                                                                                                           |
| The entity already comes from elsewhere                | The catalog keeps the existing one                                                                                                  |
| No file matches at all                                 | Entities are kept, as that is more likely a mistake in the pattern. They are removed if plugins that said so deleted the last files |
| A provider is removed from the config                  | Its entities are removed, unless `catalog.orphanProviderStrategy` is `keep`                                                         |

All but the first and last are logged, with the file or entity. Each scan also
logs how many files it found, downloaded and found broken, and how many entities
it supplied. Only files that changed are downloaded, except in the first scan
after a start.

Last good versions are kept in memory. If you run several replicas of the
backend, set `scope: local` in the `schedule`, so that each one scans and knows
the latest.
