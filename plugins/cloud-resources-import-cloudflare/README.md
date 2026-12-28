# cloud-resources-import-cloudflare

The Cloudflare provider for the
[cloud resources importer](../cloud-resources-import/README.md). It discovers
these resources in each Cloudflare account:

| Cloudflare                 | Type         | Fields the importer owns                                                 |
| -------------------------- | ------------ | ------------------------------------------------------------------------ |
| Account                    | `account`    | `accountId`                                                              |
| Zone                       | `dns-zone`   | `domain`, `visibility` (`public`), `nameservers`                         |
| DNS record, opt-in         | `dns-record` | `dnsZone`, `domain`, `recordType`, `values`, `ttl`, `proxied`, `targets` |
| R2 bucket                  | `bucket`     | `region` (the bucket's location hint)                                    |
| D1 database                | `database`   | `engine` (`sqlite`)                                                      |
| Queue                      | `queue`      | `deadLetterQueue`                                                        |
| Worker                     | `function`   | `triggers` (the queues it consumes)                                      |
| WAF custom rules of a zone | `firewall`   | `rules`, `appliesTo` (the zone)                                          |

Every resource also gets `vendor`, `externalId` and `account`. Zones, D1
databases and queues use Cloudflare's ids. R2 buckets and Workers have no id,
so their `externalId` is `<account id>/r2/<bucket>` and
`<account id>/workers/<script>`.

### DNS records

`dns-record` is opt-in, as zones can have hundreds of records and each one gets
a file. To import them, add `dns-record` to the source's `types`, along with
every other type you want, and give the token DNS Read.

- Records with the same name and type are one resource, for example all of a
  domain's `MX` records. Its `externalId` is `<zone id>/dns/<name>/<type>`, so
  it stays the same when a record is deleted and made again.
- `values` holds the records' contents, with the priority of `MX` records in
  front. That includes `TXT` records, so check that yours hold nothing that
  shouldn't be in the entity repo.
- `ttl` is left out when it's automatic.
- `targets` are the resources a record points at. See
  [DNS records](../cloud-resources-import/README.md#dns-records).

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
- Zone WAF: Read, for `firewall`
- DNS: Read, for `dns-record`

## Source options

```yaml
sources:
  - vendor: cloudflare
    # Default: every account the token can see.
    accounts:
      - 0123456789abcdef0123456789abcdef
      # alias prefixes the account's entity names; defaults to its name
      - { id: fedcba9876543210fedcba9876543210, alias: marketing }
    types: [dns-zone, bucket] # default: all of the types above but opt-in ones
```

Each account is one scope. If a call for an account fails, for example
because the token can't read R2 or R2 isn't enabled, the account is reported
as a failed scope, and nothing of Cloudflare is deleted in that run. List the
`types` the token can read to avoid that.

Rate limits (429) and server errors are retried, using `Retry-After` when
Cloudflare sends it.

## Limits

- A WAF rule's `description` has its action and expression. `action` is only
  set for rules that block (`deny`) or skip (`allow`). Rules are sorted, so
  their order isn't the order Cloudflare runs them in. Disabled rules are left
  out, and so are managed rulesets and rate limits.
- R2 buckets in a jurisdiction (such as `eu`) aren't listed, only the
  account's default buckets.
- Zones are always `public`, and Workers don't get a `runtime`.
