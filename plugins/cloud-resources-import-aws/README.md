# cloud-resources-import-aws

The AWS provider for the
[cloud resources importer](../cloud-resources-import/README.md). It reads an
organization, and these resources in each of its accounts:

| AWS                                                        | Type                | Fields the importer owns                                                                        |
| ---------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------- |
| Organization, organizational unit, account                 | `account`           | `accountId`, `parent`                                                                           |
| VPC                                                        | `network`           | `cidrBlocks`, `peers`                                                                           |
| Subnet                                                     | `subnet`            | `network`, `cidrBlock`, `zone`                                                                  |
| S3 bucket                                                  | `bucket`            | `versioning`, `publicAccess`, `encryptionKey`                                                   |
| RDS or Aurora database, DynamoDB table                     | `database`          | `engine`, `engineVersion` (minor), `tier`, `highAvailability`, `endpoint`, `network`, `subnets` |
| ElastiCache                                                | `cache`             | `engine`, `engineVersion` (minor), `tier`, `endpoint`                                           |
| SQS queue                                                  | `queue`             | `fifo`, `url`, `deadLetterQueue`                                                                |
| SNS topic                                                  | `topic`             | `subscribers` (queues and functions)                                                            |
| ECS cluster                                                | `cluster`           |                                                                                                 |
| EKS cluster                                                | `cluster`           | `kubernetesVersion`, `endpoint`, `network`, `subnets`                                           |
| Lambda function                                            | `function`          | `runtime`, `triggers` (queues and tables), `identity`, `network`, `subnets`                     |
| ECR repository                                             | `registry`          | `format`, `url`, `visibility`                                                                   |
| Route 53 hosted zone                                       | `dns-zone`          | `domain`, `visibility`, `nameservers`                                                           |
| Route 53 record set, opt-in                                | `dns-record`        | `dnsZone`, `domain`, `recordType`, `values`, `ttl`, `routingPolicy`, `targets`                  |
| ACM certificate                                            | `certificate`       | `domains`, `issuer`, `autoRenew`, `expiresAt` (only without renewal)                            |
| CloudFront distribution                                    | `cdn`               | `domains`, `origins` (buckets)                                                                  |
| Application, Network or Gateway Load Balancer              | `load-balancer`     | `scheme`, `layer`, `dnsName`, `targets`, `network`, `subnets`                                   |
| Secrets Manager secret (never its value)                   | `secret`            | `rotation`, `encryptionKey`                                                                     |
| KMS customer key                                           | `key`               | `purpose`, `protection`, `rotation`                                                             |
| Internet, NAT, virtual private or transit gateway          | `gateway`           | `gatewayType`, `networks`, `subnet`, `publicIps`                                                |
| Security group (not default ones), Network Firewall policy | `firewall`          | `rules` (security groups), `appliesTo`, `network`                                               |
| VPC interface endpoint                                     | `private-endpoint`  | `service`, `subnet`, `dnsName`, `network`                                                       |
| API Gateway REST, HTTP or WebSocket API                    | `api-gateway`       | `protocol`, `endpoint`, `domains`, `backends`                                                   |
| Kinesis data stream, MSK cluster, MSK topic                | `stream`            | `engine`, `partitions`, `retention`, `consumers` (functions), `encryptionKey`                   |
| ECS service, App Runner service                            | `container-service` | `image` (without tag or digest), `cluster`, `subnets`, `identity`                               |
| Redshift cluster or Serverless workgroup                   | `warehouse`         | `engine`, `endpoint`, `encryptionKey`, `network`, `subnets`                                     |
| EFS file system, FSx file system (with `includeFsx`)       | `filesystem`        | `protocol`, `throughput`, `encryptionKey`, `network`, `subnets`                                 |
| EC2 instance, opt-in                                       | `vm`                | `machineType`, `image`, `zone`, `network`, `subnet`                                             |
| IAM role, opt-in                                           | `identity`          | `principal`, `principalType`                                                                    |

Every resource also gets `vendor`, `externalId`, `account` and, unless it is
global, `region`. The `externalId` is the ARN, except for accounts, units and
the organization, which use their id, and Route 53 records, which have no ARN:
theirs is `<zone ARN>/recordset/<name>/<type>`, with the set identifier at the
end if there is one.

### DNS records

`dns-record` is opt-in, as zones can have hundreds of records and each one gets
a file. To import them, add `dns-record` to the source's `types`, along with
every other type you want.

- An alias has the name it points at in `values`, and no `ttl`.
- `values` includes those of `TXT` records, so check that yours hold nothing
  that shouldn't be in the entity repo.
- A zone's own `NS` and `SOA` records are left out. The zone has its
  `nameservers`.
- `targets` are the resources a record points at. See
  [DNS records](../cloud-resources-import/README.md#dns-records).
- A role of your own needs `route53:ListResourceRecordSets`, which is now in
  `READ_ONLY_POLICY`.

## Setup

```ts
import { createAwsProvider } from '@beverts312/backstage-plugin-cloud-resources-import-aws';

const providers = [createAwsProvider()];
```

The provider starts with the AWS SDK's default credentials: environment
variables, `AWS_PROFILE`, SSO, or the role of a container or of GitHub Actions.

- **To import a whole organization**, use credentials of the management
  account, or of a delegated administrator for AWS Organizations. They need
  `organizations:Describe*` and `organizations:List*`, and `sts:AssumeRole` on
  the role below.
- **In every other account**, the provider assumes a role. By default that is
  `OrganizationAccountAccessRole`, which AWS makes in accounts created from the
  organization. It is an administrator, so the provider limits its own sessions
  to the read-only actions in `READ_ONLY_POLICY`
  ([session.ts](src/session.ts)).
- **For a role of your own**, give it `READ_ONLY_POLICY`, let the first
  account assume it, and set `role`. The first account's own credentials aren't
  limited by the provider, so give those the same policy too.

## Source options

```yaml
sources:
  - vendor: aws
    # Default: every active account of the organization.
    accounts:
      - '123456789012'
      # alias prefixes the account's entity names; defaults to its name
      - { id: '210987654321', alias: prod }
    role: BackstageImporter # default: OrganizationAccountAccessRole
    regions: [us-east-1, us-west-2] # default: see below
    includeDefaultVpcs: true # default: false
    includeFsx: true # default: false
    types: [account, bucket] # default: all of the types above but opt-in ones
```

Without `regions`, every region is scanned that AWS turns on by default. List
the ones you use to make a run faster, and to include regions you opted in to.

Each account and region is a scope, and so are the global services of each
account. If a scope fails, for example because a role can't be assumed, it is
reported, and nothing of AWS is deleted in that run. Throttled requests are
retried.

## Limits

- Default VPCs and their subnets are left out, as every region of every account
  has them. Nothing refers to them either.
- `publicAccess` is only set, to `false`, when the bucket blocks all public
  access.
- `identity` is only set when the source also imports the `identity` type, and
  a load balancer's instances are only `targets` when it imports `vm`.
- Aurora clusters and Redis groups stand for their instances. Clusters don't
  get a `network`, as RDS doesn't return it with them.
- A CloudFront distribution's `origins` are only the ones that are buckets.
- A security group's rules for another group or a prefix list say so in their
  `description`, such as `from sg-123`. `appliesTo` has only load balancers,
  EKS clusters and VMs, and only of types that the source imports.
- Network Firewall policies don't get `rules`.
- A private endpoint has room for one `subnet`, so it gets the first by id.
  `service` is only set when the same account and region provide the service.
- An API's `backends` are functions and load balancers. Integrations with a
  stage variable in their address are left out.
- MSK topics are only imported from provisioned clusters with Kafka 3.6 or
  later. For other clusters, the cluster has the `consumers`.
- `partitions` is left out for on-demand Kinesis streams, and `publicIps` for
  regional NAT gateways, as AWS changes those by itself. ECS services don't get
  a `desiredCount`, for the same reason.
- Classic Load Balancers, public ECR repositories, keys that AWS manages,
  secrets that services such as RDS make, and domain registrations aren't
  imported.
