# cloud-resources-import-google

The Google Cloud provider for the
[cloud resources importer](../cloud-resources-import/README.md). It reads
everything under an organization, folder or project from
[Cloud Asset Inventory](https://cloud.google.com/asset-inventory/docs/overview):

| Google Cloud                                                | Type                | Fields the importer owns                                                   |
| ----------------------------------------------------------- | ------------------- | -------------------------------------------------------------------------- |
| Organization, folder, project                               | `account`           | `accountId`, `parent`                                                      |
| VPC network                                                 | `network`           | `peers`                                                                    |
| Subnetwork                                                  | `subnet`            | `network`, `cidrBlock`                                                     |
| Cloud Storage bucket                                        | `bucket`            | `versioning`, `publicAccess`, `encryptionKey`                              |
| Cloud SQL instance, Firestore database, Spanner instance    | `database`          | `engine`, `engineVersion`, `tier`, `highAvailability`, `network`           |
| Memorystore for Redis or Memcached instance                 | `cache`             | `engine`, `engineVersion`, `tier`, `network`                               |
| Pub/Sub topic                                               | `topic`             | `subscribers` (services and functions with a push subscription)            |
| GKE cluster                                                 | `cluster`           | `kubernetesVersion` (minor), `endpoint`, `network`, `subnets`              |
| Cloud Run function, both generations                        | `function`          | `runtime`, `triggers` (topics and buckets), `identity`                     |
| Cloud Run service                                           | `container-service` | `image` (without tag or digest), `subnets` (direct VPC egress), `identity` |
| Artifact Registry repository                                | `registry`          | `format`, `url`                                                            |
| Cloud DNS zone                                              | `dns-zone`          | `domain`, `visibility`, `nameservers`                                      |
| Compute Engine or Certificate Manager certificate           | `certificate`       | `domains`, `autoRenew`, `expiresAt` (self-managed only)                    |
| Forwarding rule                                             | `load-balancer`     | `scheme`, `layer`, `network`, `subnets`                                    |
| Secret Manager secret (never its value)                     | `secret`            | `rotation`, `encryptionKey`                                                |
| Cloud KMS key                                               | `key`               | `purpose`, `protection`, `rotation`                                        |
| Cloud Router (with its Cloud NAT), Cloud VPN gateway        | `gateway`           | `gatewayType`, `networks`, `publicIps`                                     |
| VPC firewall rule, firewall policy                          | `firewall`          | `rules`, `appliesTo`, `network`                                            |
| Private Service Connect endpoint                            | `private-endpoint`  | `service`, `subnet`, `network`                                             |
| API Gateway gateway, Apigee instance (with `includeApigee`) | `api-gateway`       | `protocol`, `endpoint`                                                     |
| Managed Service for Apache Kafka cluster or topic           | `stream`            | `engine`, `partitions`, `encryptionKey`                                    |
| BigQuery dataset                                            | `warehouse`         | `engine`, `encryptionKey`                                                  |
| Filestore instance                                          | `filesystem`        | `protocol`, `encryptionKey`, `network`                                     |
| Compute Engine instance, opt-in                             | `vm`                | `machineType`, `zone`, `network`, `subnet`                                 |
| Service account, opt-in                                     | `identity`          | `principal`, `principalType`                                               |

Every resource also gets `vendor`, `externalId`, `account` and, unless it is
global, `region`. The `externalId` is:

- the project id, `folders/<number>` or `organizations/<number>` for accounts
- the name of a bucket, and the email of a service account
- the full resource name for everything else, with the project's id, such as
  `compute.googleapis.com/projects/my-app/global/networks/default`

## Setup

```ts
import { createGoogleProvider } from '@beverts312/backstage-plugin-cloud-resources-import-google';

const providers = [createGoogleProvider()];
```

The provider uses
[Application Default Credentials](https://cloud.google.com/docs/authentication/application-default-credentials),
so a service account key, Workload Identity and Workload Identity Federation
all work. It needs:

- **Cloud Asset Viewer** (`roles/cloudasset.viewer`) on each scope. It is
  read-only and covers every type above.
- **Organization Viewer** (`roles/resourcemanager.organizationViewer`), only
  when the source doesn't list `scopes`.
- The **Cloud Asset API** (`cloudasset.googleapis.com`) enabled in the
  project of the credentials.

To use your own login instead, name a project that has the API enabled:

```sh
gcloud auth application-default login
gcloud auth application-default set-quota-project <project id>
```

## Source options

```yaml
sources:
  - vendor: google
    # Default: every organization the credentials can see.
    scopes:
      - organizations/123456789012
      - folders/210987654321
      - projects/my-project
    types: [account, bucket] # default: all of the types above but opt-in ones
    includeApigee: true # default: false
```

If a scope fails, it is reported, and nothing of Google is deleted in that
run. Rate limits (429) and server errors are retried.

## Limits

- Cloud Asset Inventory can be a few minutes behind.
- A load balancer is one resource per forwarding rule, so one that serves both
  HTTP and HTTPS is two. Their `targets` aren't imported. Classic VPN rules and
  rules for a single VM are left out.
- `publicAccess` is only set, to `false`, when public access prevention is
  enforced on the bucket itself.
- `identity` is only set when the source also imports the `identity` type.
- GKE nodes aren't imported as `vm`, nor are resources of projects that are
  being deleted.
- Memorystore for Valkey, Redis Cluster and AlloyDB aren't imported.
- Cloud NAT is a setting of a router, so a router with it is a `nat` gateway. A
  router without it gets no `gatewayType`. `publicIps` has only the addresses
  you reserved.
- A firewall rule without a target applies to its whole network. Rules for a tag
  or service account apply to the VMs and GKE clusters that have it, if the
  source imports those types, and say so in their `description`. Disabled rules
  are left out of `rules`, and so are the firewall rules GKE makes.
- An API gateway doesn't get `backends`, as Cloud Asset Inventory doesn't have
  its API config's OpenAPI document. Kafka topics don't get `consumers`.
- Pub/Sub Lite isn't imported.
- If Cloud Asset Inventory doesn't have one of the newer types (gateways,
  firewalls, private endpoints, API gateways, Kafka, BigQuery and Filestore),
  the import goes on without it and doesn't report it.
