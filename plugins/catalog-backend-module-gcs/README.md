# catalog-backend-module-gcs

Adds the entities in YAML files in Google Cloud Storage buckets to the Backstage
catalog, and keeps them in sync.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-gcs'));
```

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

## When entities change

Files are read at startup and on the schedule. The refresh button on an entity
doesn't read its file again.

- If a file is deleted or no longer matches, its entities are removed.
- If the bucket or a file can't be read, or a file has an invalid entity,
  **nothing changes until a later scan succeeds**. The log says which file it is.
- If no file matches at all, the entities are kept, as that is more likely a
  mistake in the pattern.
- An entity that `allow` doesn't have is left out, and the rest of its file is
  used. If two files have the same entity, the first by name is used. Both are
  logged.
- When a provider is removed from the config, its entities are removed too,
  unless `catalog.orphanProviderStrategy` is `keep`.
