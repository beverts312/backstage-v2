# Cloud Resources field reference

Cloud resources are catalog `Resource` entities whose `spec.type` is one of the
types below. Resources with any other type are left alone. Every field is
optional, and keys outside this reference, such as `owner` and `lifecycle`, are
kept as they are.

The schemas live in `@beverts312/backstage-plugin-cloud-resources-common`
(`src/schemas.ts`); the processor that checks them and emits relations is in
`@beverts312/backstage-plugin-catalog-backend-module-cloud-resources`. A
resource with a malformed known field gets a processing error on its catalog
entity, and no relations are emitted for it. Example data for every type is in
[`packages/dev-backend/examples/cloud-resources.yaml`](../../../packages/dev-backend/examples/cloud-resources.yaml).

```yaml
apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name: orders-db
spec:
  type: database
  owner: team-orders
  vendor: aws
  account: aws-prod
  region: us-east-1
  environment: production
  externalId: arn:aws:rds:us-east-1:123456789012:db:orders
  network: prod-vpc
  subnets:
    - prod-private-a
    - prod-private-b
  engine: postgres
  engineVersion: '17'
  highAvailability: true
```

## Common fields

| Field         | Type                      | Meaning                                                                                                                  |
| ------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `vendor`      | string                    | `aws`, `google`, `azure`, `cloudflare` or `github` get icons, terminology and console links. Any other value is allowed. |
| `account`     | reference to an `account` | Where the resource lives.                                                                                                |
| `region`      | string                    | The region.                                                                                                              |
| `externalId`  | string                    | The vendor's own id (ARN, self-link, id). Used for the console link.                                                     |
| `environment` | string                    | For example `production`.                                                                                                |
| `network`     | reference                 | The network it is attached to. Set it on every `subnet`: diagrams nest subnets in their network through it.              |

Strings must not be empty. References are written as an entity reference. When
the kind is left out it is `resource`, and the namespace is the entity's own:
`aws-prod` means `resource:<namespace>/aws-prod`. Other kinds can be written in
full, e.g. `queue:default/orders`.

## Types

Reference fields are shown as `ref`; the relation they produce is in
[Relations](#relations).

| Type                | Examples                                                                                            | Fields                                                                                                                                         |
| ------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `account`           | AWS account / org / OU, Google project / folder, Azure subscription, GitHub org, Cloudflare account | `accountId`, `parent` (ref → account)                                                                                                          |
| `network`           | AWS VPC, Google VPC network, Azure VNet                                                             | `cidrBlocks[]`, `peers[]` (refs)                                                                                                               |
| `subnet`            | AWS subnet, Google subnetwork                                                                       | `cidrBlock`, `zone`, `visibility` (`public` \| `private`)                                                                                      |
| `bucket`            | S3, GCS, Azure Blob container, R2                                                                   | `versioning`, `publicAccess`, `encryptionKey` (ref → key), `storageClass`, `labels`, `lifecycleRules[]`, `cors[]`                              |
| `database`          | RDS/Aurora, Cloud SQL, Azure SQL, D1, PlanetScale                                                   | `engine`, `engineVersion`, `tier`, `highAvailability`, `endpoint`, `subnets[]` (refs → subnet)                                                 |
| `cache`             | ElastiCache, Memorystore, Upstash                                                                   | `engine` (`redis` \| `valkey` \| `memcached`), `engineVersion`, `tier`, `endpoint`, `subnets[]` (refs → subnet)                                |
| `queue`             | SQS, Service Bus queue, Cloudflare Queues                                                           | `fifo`, `deadLetterQueue` (ref → queue), `url`                                                                                                 |
| `topic`             | SNS, Pub/Sub, Kafka topic                                                                           | `subscribers[]` (refs → queue / function)                                                                                                      |
| `cluster`           | EKS, GKE, AKS                                                                                       | `kubernetesVersion`, `endpoint`, `kubernetesClusterName`, `subnets[]` (refs → subnet)                                                          |
| `function`          | Lambda, Cloud Run functions, Azure Functions, Cloudflare Workers                                    | `runtime`, `triggers[]` (refs → topic / queue / bucket), `identity` (ref), `subnets[]` (refs → subnet)                                         |
| `registry`          | ECR, Artifact Registry, GHCR                                                                        | `format` (e.g. `docker`, `npm`, `maven`), `url`, `visibility` (`public` \| `private`)                                                          |
| `vm`                | EC2, Compute Engine, Azure VM                                                                       | `machineType`, `image`, `zone`, `subnet` (ref)                                                                                                 |
| `dns-zone`          | Route 53, Cloud DNS, Cloudflare zone                                                                | `domain`, `visibility` (`public` \| `private`), `nameservers[]`                                                                                |
| `dns-record`        | Route 53 record set, Cloudflare DNS record                                                          | `dnsZone` (ref → dns-zone), `domain`, `recordType` (e.g. `CNAME`), `values[]`, `ttl` (seconds), `proxied`, `routingPolicy`, `targets[]` (refs) |
| `certificate`       | ACM, Google-managed certificate, cert-manager                                                       | `domains[]`, `issuer`, `expiresAt`, `autoRenew`                                                                                                |
| `cdn`               | CloudFront, Cloudflare, Fastly                                                                      | `domains[]`, `origins[]` (refs → bucket / load-balancer / function)                                                                            |
| `load-balancer`     | ALB/NLB, Cloud Load Balancing                                                                       | `scheme` (`external` \| `internal`), `layer` (`l4` \| `l7`), `dnsName`, `targets[]` (refs), `subnets[]` (refs)                                 |
| `secret`            | Secrets Manager, Secret Manager, Vault                                                              | `rotation` (`enabled`, `interval`), `encryptionKey` (ref → key)                                                                                |
| `key`               | KMS, Cloud KMS, Key Vault key                                                                       | `purpose` (`encrypt` \| `sign` \| `mac`), `protection` (`software` \| `hsm`), `rotation` (`enabled`, `interval`)                               |
| `identity`          | IAM role, service account, managed identity                                                         | `principal`, `principalType` (`role` \| `service-account` \| `managed-identity`), `trustedBy[]`, `access[]` (see below)                        |
| `gateway`           | Internet / NAT / VPN / Transit Gateway, Cloud NAT, Cloud VPN, Azure NAT / VPN gateway               | `gatewayType` (`internet` \| `nat` \| `vpn` \| `transit`), `networks[]` (refs → network), `subnet` (ref), `publicIps[]`                        |
| `firewall`          | Security group, VPC firewall rule, network security group, Cloudflare WAF                           | `rules[]` (see below), `appliesTo[]` (refs)                                                                                                    |
| `private-endpoint`  | VPC endpoint (PrivateLink), Private Service Connect, Azure private endpoint                         | `service` (ref), `subnet` (ref), `dnsName`                                                                                                     |
| `api-gateway`       | API Gateway, Google API Gateway / Apigee, Azure API Management                                      | `protocol` (e.g. `http`, `rest`, `websocket`), `endpoint`, `domains[]`, `backends[]` (refs)                                                    |
| `stream`            | Kinesis, MSK / Kafka, Event Hubs, Google Managed Kafka                                              | `engine`, `partitions` (number), `retention`, `consumers[]` (refs), `encryptionKey` (ref → key)                                                |
| `container-service` | ECS service, Cloud Run service, Azure Container Apps, App Runner, Cloudflare Containers             | `image`, `desiredCount` (number), `cluster` (ref → cluster), `subnets[]` (refs → subnet), `identity` (ref)                                     |
| `warehouse`         | Redshift, BigQuery dataset, Synapse, Snowflake                                                      | `engine`, `endpoint`, `encryptionKey` (ref → key), `subnets[]` (refs → subnet)                                                                 |
| `filesystem`        | EFS, Filestore, Azure Files, a NAS share                                                            | `protocol` (`nfs` \| `smb`), `throughput`, `encryptionKey` (ref → key), `subnets[]` (refs → subnet), `server` (ref), `mounts[]` (see below)    |

A `bucket` can also have `media`, which makes it a store of the
[media plugin](../../media-node/README.md#buckets-in-the-catalog). An import keeps it.

A `filesystem` can have a `server`, the machine that has it, such as a NAS. `mounts[]` says
what mounts it and where:

```yaml
mounts:
  - by: component:default/backstage
    path: /media # absolute
```

The [storage](../../storage/README.md) plugin can browse those that Backstage itself mounts.

Secrets hold metadata only, never values.

A bucket's `storageClass` is the vendor's own name, such as `NEARLINE`, and
`labels` maps names to values (tags on S3). A lifecycle rule has:

- `action`: `delete`, `set-storage-class` (which needs a `storageClass`) or
  `abort-multipart-upload`
- `ageDays`, `noncurrentDays` (days since a newer version replaced the object)
  or `newerVersions` (how many newer versions there are). At least one is
  required, and all that are set must match. `abort-multipart-upload` takes only
  `ageDays`.
- `prefixes[]`, to limit the rule to object names that start with one of them

Unlike elsewhere, an unknown key in a lifecycle rule is an error, because a rule
without its misspelt condition would match too much. A `cors` rule has
`origins[]`, `methods[]`, `responseHeaders[]` and `maxAgeSeconds`; the first two
are required.

```yaml
storageClass: NEARLINE
labels:
  team: orders
lifecycleRules:
  - action: delete
    ageDays: 30
    prefixes: ['tmp/']
  - action: set-storage-class
    storageClass: COLDLINE
    noncurrentDays: 7
cors:
  - origins: ['https://example.com']
    methods: [GET]
    responseHeaders: [Content-Type]
    maxAgeSeconds: 3600
```

The importers don't set these fields, and keep what you write in them.
[`terraform/`](../../../terraform/README.md) can apply them to Cloud Storage and S3.

S3 can't do all of this. Terraform rejects these for a bucket with vendor `aws`, but the
catalog takes them:

- `storageClass` on the bucket, as S3 has no default class. Use a `set-storage-class` rule.
- `ageDays` in the same rule as `noncurrentDays` or `newerVersions`, and `newerVersions`
  without `noncurrentDays`.
- `*` in `responseHeaders`. On S3, these are also the headers that a page may send.

With versioning on, `delete` with `ageDays` only adds a delete marker on S3. The
[module's README](../../../terraform/modules/s3-bucket/README.md#lifecycle-rules) has the details.

An `identity` can say who may act as it, in `trustedBy[]`, and what it can access, in
`access[]`. Each entry of `trustedBy` has one of:

- `github`: a repo, as `owner/name`, whose GitHub Actions may act as the identity. It needs
  a `branch`, or `anyBranch: true` to let in every branch, and pull requests with them.
- `identity`: a reference to another identity
- `service`: an AWS service, such as `lambda.amazonaws.com`. Only with vendor `aws`.

Each entry of `access` has a `resource`, which is a reference, and a `level`:

| Level   | `bucket`                                    | `secret`                                |
| ------- | ------------------------------------------- | --------------------------------------- |
| `read`  | List and read objects                       | Read the value                          |
| `write` | `read`, and add, replace and delete objects | Add versions, but **not** read them     |
| `admin` | `write`, and change the bucket's settings   | `read` and `write`, and manage versions |

No level lets an identity change who has access.

```yaml
# Google Cloud
vendor: google
externalId: orders-api@example-identities.iam.gserviceaccount.com
principalType: service-account
trustedBy:
  - github: example/orders
    branch: main
  - identity: resource:default/shop-deployer
access:
  - resource: resource:default/shop-assets
    level: read
```

```yaml
# AWS
vendor: aws
externalId: arn:aws:iam::123456789012:role/catalog/orders-api
principalType: role
trustedBy:
  - service: lambda.amazonaws.com
access:
  - resource: resource:default/shop-orders
    level: write
```

- As in lifecycle rules, an unknown key in an entry is an error. So are wildcards, and a
  resource that is listed twice.
- Write references in full, with the kind and namespace.
- The catalog doesn't check what a reference points to, so it takes `access` to a type that
  has no levels, such as a queue.
- With either field, `principal` must be the same as `externalId`, or left out.
- The importers don't set these fields, and keep what you write in them.
  [`terraform/`](../../../terraform/README.md#identities) can apply them on Google Cloud and AWS.
- The identity's page shows both, and a resource's page shows which identities can access
  it. That is what the catalog asks for: access that was granted elsewhere isn't shown.

A `dns-record` holds every value a name has for one record type, so a domain's
`MX` records are one resource. `values[]` is what the record says, and
`targets[]` the resources that it leads to, such as a load balancer or CDN.

Cloud Run services are `container-service` resources. Cloud Run functions
(formerly Cloud Functions) are `function` resources. Before 0.3, Google's
`function` was called "Cloud Run service", so Cloud Run services added then
may still be `type: function`: change them to `container-service`.

A firewall rule has `direction` (`ingress` \| `egress`), `action` (`allow` \|
`deny`), `protocol`, `ports` (e.g. `443` or `8000-8100`), `cidrBlocks[]` (the
source for ingress, the destination for egress) and `description`. All are
optional. `appliesTo[]` lists what the firewall protects: instances, load
balancers, clusters, or a whole network.

The "→ type" notes say what a reference is meant to point at. The processor does
not check the target's kind or type, and a reference to a resource that is not
in the catalog yet still produces a relation.

## Relations

The catalog processor turns reference fields into relations on both ends.

| Field                                                                                                                    | Relation from this resource                                                              |
| ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `account`                                                                                                                | `partOf` the account (and the account `hasPart` this)                                    |
| `network`, `subnet`, `encryptionKey`, `identity`, `deadLetterQueue`, `parent`, `dnsZone`, `service`, `cluster`, `server` | `dependsOn` the target (and the target `dependencyOf` this)                              |
| `triggers[]`, `origins[]`, `targets[]`, `peers[]`, `subnets[]`, `networks[]`, `backends[]`                               | `dependsOn` each target (and each target `dependencyOf` this)                            |
| `subscribers[]` (topic), `consumers[]` (stream)                                                                          | each subscriber or consumer `dependsOn` the topic or stream (and it `dependencyOf` each) |
| `mounts[].by` (filesystem)                                                                                               | what mounts it `dependsOn` the file system (and the file system `dependencyOf` it)       |
| `appliesTo[]` (firewall)                                                                                                 | each protected resource `dependsOn` the firewall (and the firewall `dependencyOf` it)    |
| `access[].resource` (identity)                                                                                           | `dependsOn` each resource it can access (and each `dependencyOf` the identity)           |
| `trustedBy[].identity` (identity)                                                                                        | each of those identities `dependsOn` this one (and this one `dependencyOf` each)         |

An account's `parent` is a `dependsOn` relation too, so an account page follows
the `dependsOn` targets that are accounts to find its parent.

The entity page shows these as "Lives in", "Contains", "Depends on" and "Used
by" on the related resources card.

Use `subnets[]` on a database, cache, cluster, function (VPC connector) or load
balancer to say which subnets it runs in, as `subnet` does for a `vm`. Keep
`network` set as well: it still says which network the resource is in when the
subnets are not in the catalog.

## Edge kinds

The catalog relations above say only that one resource depends on another.
`getResourceEdges(entity)` in the common package gives each reference a kind,
for diagrams. It reads the entity's spec, so it needs no extra catalog data,
and it returns nothing for an invalid resource.

| Field                    | Edge                                            | Kind              |
| ------------------------ | ----------------------------------------------- | ----------------- |
| `account`, `parent`      | the account → this resource                     | `contains`        |
| `dnsZone`                | the zone → this record                          | `contains`        |
| `server`                 | the server → this file system                   | `contains`        |
| `mounts[].by`            | what mounts it → this file system               | `mounts`          |
| `network`, `subnet`      | this resource → the network/subnet              | `attached-to`     |
| `subnets[]`              | this resource → each subnet                     | `attached-to`     |
| `networks[]`             | this gateway → each network it connects         | `attached-to`     |
| `cluster`                | this container service → the cluster it runs on | `attached-to`     |
| `targets[]`, `origins[]` | this resource → each target/origin              | `routes-to`       |
| `service`                | this private endpoint → the service             | `routes-to`       |
| `backends[]`             | this API gateway → each backend                 | `routes-to`       |
| `peers[]`                | this network → each peer                        | `peers-with`      |
| `triggers[]`             | each trigger → this function                    | `triggers`        |
| `subscribers[]`          | this topic → each subscriber                    | `publishes-to`    |
| `consumers[]`            | this stream → each consumer                     | `publishes-to`    |
| `encryptionKey`          | this resource → the key                         | `encrypted-by`    |
| `identity`               | this resource → the identity                    | `runs-as`         |
| `trustedBy[].identity`   | each of those identities → this identity        | `runs-as`         |
| `access[].resource`      | this identity → each resource it can access     | `can-access`      |
| `deadLetterQueue`        | this queue → the dead-letter queue              | `dead-letters-to` |
| `appliesTo[]`            | this firewall → each protected resource         | `protects`        |

The fields and their kinds are exported as `RESOURCE_EDGE_FIELDS`. A
`can-access` edge has the level as its `label`.

For what no field says, such as a service that uses a database, set the
catalog's own `spec.dependsOn`. Its references need a kind, as in
`resource:default/orders-db`. Diagrams draw it as "Depends on", also from
components, and draw a system's components as "Has part". See
[Topology](../README.md#topology) for how the fields place a resource.

## Vendors

| `vendor`     | Name         | Account is called   | Console link                                             |
| ------------ | ------------ | ------------------- | -------------------------------------------------------- |
| `aws`        | AWS          | AWS account         | From an ARN `externalId`; S3 buckets open the S3 console |
| `google`     | Google Cloud | Google project      | Projects, folders, organizations and buckets             |
| `azure`      | Azure        | Azure subscription  | From an Azure resource id (`/subscriptions/…`)           |
| `cloudflare` | Cloudflare   | Cloudflare account  | Accounts                                                 |
| `github`     | GitHub       | GitHub organization | Organizations                                            |

When no link can be built from `externalId`, the first entry of
`metadata.links` is used.

## Importing

The [cloud resources importer](../../cloud-resources-import/README.md) writes
these entities for you, one file per resource, in the repo that the catalog
reads. Run it with its [CLI](../../cloud-resources-import-cli/README.md).

An import sets some fields, and leaves the rest of the file to you:

- **The importer owns** `type`, `vendor`, `externalId`, `account` and `region`,
  and the fields in the table. What you change in them is overwritten by the
  next import.
- **You own** everything else, such as the description, tags, links,
  `owner`, `system`, `lifecycle` and `environment`. The importer can set some of
  these from the resource's tags, but only when it makes the file.
- **To take over a field** that the importer owns, list it in the annotation
  `cloud-resources.beverts312.io/unmanaged-fields`, such as `tier,engineVersion`.
- **To freeze a file**, set `cloud-resources.beverts312.io/import: ignore`. It is
  never updated or deleted.
- **When a resource is gone**, the import deletes its file, but only one that it
  made itself, and
  [not after a scan that failed](../../cloud-resources-import/README.md#deletions).

| Type                | AWS                                                                                     | Google Cloud                                                     | Cloudflare                                                                        |
| ------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `account`           | `accountId`, `parent`                                                                   | `accountId`, `parent`                                            | `accountId`                                                                       |
| `network`           | `cidrBlocks`, `peers`                                                                   | `peers`                                                          | —                                                                                 |
| `subnet`            | `network`, `cidrBlock`, `zone`                                                          | `network`, `cidrBlock`                                           | —                                                                                 |
| `bucket`            | `versioning`, `publicAccess`, `encryptionKey`                                           | `versioning`, `publicAccess`, `encryptionKey`                    | only the fields above                                                             |
| `database`          | `engine`, `engineVersion`, `tier`, `highAvailability`, `endpoint`, `network`, `subnets` | `engine`, `engineVersion`, `tier`, `highAvailability`, `network` | `engine`                                                                          |
| `cache`             | `engine`, `engineVersion`, `tier`, `endpoint`                                           | `engine`, `engineVersion`, `tier`, `network`                     | —                                                                                 |
| `queue`             | `fifo`, `url`, `deadLetterQueue`                                                        | —                                                                | `deadLetterQueue`                                                                 |
| `topic`             | `subscribers`                                                                           | `subscribers`                                                    | —                                                                                 |
| `cluster`           | `kubernetesVersion`, `endpoint`, `network`, `subnets`                                   | `kubernetesVersion`, `endpoint`, `network`, `subnets`            | —                                                                                 |
| `function`          | `runtime`, `triggers`, `identity`, `network`, `subnets`                                 | `runtime`, `triggers`, `identity`                                | `triggers`                                                                        |
| `registry`          | `format`, `url`, `visibility`                                                           | `format`, `url`                                                  | —                                                                                 |
| `vm`                | `machineType`, `image`, `zone`, `network`, `subnet` (opt-in)                            | `machineType`, `zone`, `network`, `subnet` (opt-in)              | —                                                                                 |
| `dns-zone`          | `domain`, `visibility`, `nameservers`                                                   | `domain`, `visibility`, `nameservers`                            | `domain`, `visibility`, `nameservers`                                             |
| `dns-record`        | `dnsZone`, `domain`, `recordType`, `values`, `ttl`, `routingPolicy`, `targets` (opt-in) | —                                                                | `dnsZone`, `domain`, `recordType`, `values`, `ttl`, `proxied`, `targets` (opt-in) |
| `certificate`       | `domains`, `issuer`, `autoRenew`, `expiresAt`                                           | `domains`, `expiresAt`, `autoRenew`                              | —                                                                                 |
| `cdn`               | `domains`, `origins`                                                                    | —                                                                | —                                                                                 |
| `load-balancer`     | `scheme`, `layer`, `dnsName`, `targets`, `network`, `subnets`                           | `scheme`, `layer`, `network`, `subnets`                          | —                                                                                 |
| `secret`            | `rotation`, `encryptionKey`                                                             | `rotation`, `encryptionKey`                                      | —                                                                                 |
| `key`               | `purpose`, `protection`, `rotation`                                                     | `purpose`, `protection`, `rotation`                              | —                                                                                 |
| `identity`          | `principal`, `principalType` (opt-in)                                                   | `principal`, `principalType` (opt-in)                            | —                                                                                 |
| `gateway`           | `gatewayType`, `networks`, `subnet`, `publicIps`                                        | `gatewayType`, `networks`, `publicIps`                           | —                                                                                 |
| `firewall`          | `rules`, `appliesTo`, `network`                                                         | `rules`, `appliesTo`, `network`                                  | `rules`, `appliesTo`                                                              |
| `private-endpoint`  | `service`, `subnet`, `dnsName`, `network`                                               | `service`, `subnet`, `network`                                   | —                                                                                 |
| `api-gateway`       | `protocol`, `endpoint`, `domains`, `backends`                                           | `protocol`, `endpoint`                                           | —                                                                                 |
| `stream`            | `engine`, `partitions`, `retention`, `consumers`, `encryptionKey`                       | `engine`, `partitions`, `encryptionKey`                          | —                                                                                 |
| `container-service` | `image`, `cluster`, `subnets`, `identity`                                               | `image`, `subnets`, `identity`                                   | —                                                                                 |
| `warehouse`         | `engine`, `endpoint`, `encryptionKey`, `network`, `subnets`                             | `engine`, `encryptionKey`                                        | —                                                                                 |
| `filesystem`        | `protocol`, `throughput`, `encryptionKey`, `network`, `subnets`                         | `protocol`, `encryptionKey`, `network`                           | —                                                                                 |

"—" means that the importer doesn't import that type from that vendor. Types
marked "opt-in" are only imported when the source lists them in `types`. The
providers' READMEs say what each type is at the vendor, and what is left out:
[AWS](../../cloud-resources-import-aws/README.md),
[Google Cloud](../../cloud-resources-import-google/README.md) and
[Cloudflare](../../cloud-resources-import-cloudflare/README.md).
