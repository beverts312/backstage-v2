# @beverts312/backstage-plugin-catalog-backend-module-cloud-resources

Catalog backend module for the Cloud Resources plugin. It validates `Resource`
entities whose `spec.type` is a cloud resource type, and emits relations from
their reference fields (`spec.account`, `spec.network`, …).

## Installation

```bash
# From your root directory
yarn --cwd packages/backend add @beverts312/backstage-plugin-catalog-backend-module-cloud-resources
```

Then add the module to your backend in `packages/backend/src/index.ts`:

```ts
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-cloud-resources'),
);
```

## Development

Run `yarn start` in this package to start a catalog backend with only this
module added.

## What it does

For `Resource` entities whose `spec.type` is one of the cloud resource types, the
processor validates `spec` against the schema for that type. Malformed known
fields are reported as a processing error on the entity and no relations are
emitted. Unknown fields and vendors are allowed. Other resources are untouched.

References default to `kind: Resource` and the entity's own namespace, and
produce these relations:

| Field                                                                                                                                                                                                      | Relations                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `account`                                                                                                                                                                                                  | `partOf` / `hasPart`                                        |
| `network`, `subnet`, `subnets[]`, `networks[]`, `cluster`, `encryptionKey`, `identity`, `deadLetterQueue`, `parent`, `dnsZone`, `triggers[]`, `origins[]`, `targets[]`, `peers[]`, `backends[]`, `service` | `dependsOn` / `dependencyOf`                                |
| `subscribers[]` (topic), `consumers[]` (stream)                                                                                                                                                            | each subscriber or consumer `dependsOn` the topic or stream |
| `appliesTo[]` (firewall)                                                                                                                                                                                   | each protected resource `dependsOn` the firewall            |
| `access[].resource` (identity)                                                                                                                                                                             | the identity `dependsOn` what it can access                 |
| `trustedBy[].identity` (identity)                                                                                                                                                                          | the other identity `dependsOn` this one                     |

The relations come from the typed edges of `getResourceEdges` in
`@beverts312/backstage-plugin-cloud-resources-common`.
