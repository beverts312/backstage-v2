# cloud-resources-import-cloudflare

The Cloudflare provider for the
[cloud resources importer](../cloud-resources-import/README.md). It discovers
these resources in each Cloudflare account:

| Cloudflare  | Type       | Fields the importer owns                         |
| ----------- | ---------- | ------------------------------------------------ |
| Account     | `account`  | `accountId`                                      |
| Zone        | `dns-zone` | `domain`, `visibility` (`public`), `nameservers` |
| R2 bucket   | `bucket`   | `region` (the bucket's location hint)            |
| D1 database | `database` | `engine` (`sqlite`)                              |
| Queue       | `queue`    | `deadLetterQueue`                                |
| Worker      | `function` | `triggers` (the queues it consumes)              |

Every resource also gets `vendor`, `externalId` and `account`. Zones, D1
databases and queues use Cloudflare's ids. R2 buckets and Workers have no id,
so their `externalId` is `<account id>/r2/<bucket>` and
`<account id>/workers/<script>`.

## Setup

```ts
import { createCloudflareProvider } from '@beverts312/backstage-plugin-cloud-resources-import-cloudflare';

const providers = [createCloudflareProvider()];
```

The provider reads a read-only API token from `CLOUDFLARE_API_TOKEN` when a
run starts, or from the `apiToken` option. Create an account API token with
these permissions, for the types you import:

- Account Settings: Read
- Zone: Read
- Workers R2 Storage: Read
- D1: Read
- Queues: Read
- Workers Scripts: Read

## Source options

```yaml
sources:
  - vendor: cloudflare
    # Default: every account the token can see.
    accounts:
      - 0123456789abcdef0123456789abcdef
      # alias prefixes the account's entity names; defaults to its name
      - { id: fedcba9876543210fedcba9876543210, alias: marketing }
    types: [dns-zone, bucket] # default: all of the types above
```

Each account is one scope. If a call for an account fails, for example
because the token can't read R2 or R2 isn't enabled, the account is reported
as a failed scope, and nothing of Cloudflare is deleted in that run. List the
`types` the token can read to avoid that.

Rate limits (429) and server errors are retried, using `Retry-After` when
Cloudflare sends it.

## Limits

- R2 buckets in a jurisdiction (such as `eu`) aren't listed, only the
  account's default buckets.
- Zones are always `public`, and Workers don't get a `runtime`.
