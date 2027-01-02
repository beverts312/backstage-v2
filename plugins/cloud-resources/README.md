# @beverts312/backstage-plugin-cloud-resources

Pages and cards for cloud resources in the Backstage catalog: `Resource`
entities with a cloud resource `spec.type` (`account`, `network`, `bucket`,
`database`, …) and an optional `spec.vendor` (`aws`, `google`, `azure`,
`cloudflare`, `github`, …).

See the [field reference](docs/field-reference.md) for every type, its fields
and the relations it produces. Example resources for each type are in
[`packages/dev-backend/examples/cloud-resources.yaml`](../../packages/dev-backend/examples/cloud-resources.yaml).

Built on the new frontend system. Pair it with
`@beverts312/backstage-plugin-catalog-backend-module-cloud-resources`, which
validates these entities and emits their relations.

## Installation

Both halves are needed: the frontend plugin shows the resources, and the
catalog module validates them and emits the relations the pages rely on.

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-cloud-resources
yarn --cwd packages/backend add @beverts312/backstage-plugin-catalog-backend-module-cloud-resources
```

Apps that use package discovery (`app.packages: all`) pick up the frontend
plugin automatically. Add the module to your backend in
`packages/backend/src/index.ts`:

```ts
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-cloud-resources'),
);
```

Then add `Resource` entities with a cloud resource `spec.type` to the catalog;
see the [field reference](docs/field-reference.md). The catalog must allow the
`Resource` kind (`catalog.rules`).

## Entity cards

These cards go on the catalog entity overview. Each is filtered to cloud
resources, so other resources keep the default page. Like any entity card,
they can be moved or hidden in `app-config.yaml`.

| Extension                                       | Shows                                                                                                                                                    |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entity-card:cloud-resources/overview`          | Vendor, account, region, environment, ID and a console link. The link comes from the vendor registry and falls back to the first `metadata.links` entry. |
| `entity-card:cloud-resources/details`           | The fields specific to the type, such as a certificate's expiry or a database's engine and version.                                                      |
| `entity-card:cloud-resources/related-resources` | Lives in, contains, depends on and used by, from the catalog relations.                                                                                  |
| `entity-card:cloud-resources/access`            | On an `identity`, who may act as it and what it can access. On other resources, which identities can access them, and at which level.                    |

### Neighborhood card

`entity-card:cloud-resources/neighborhood` is a small diagram of what is right
next to a resource, or to a system or component that uses resources directly,
with a link to the [full diagram](#system-diagram). It is **off by default**.
Turn it on in `app-config.yaml`. Cards that are listed there come before the
others:

```yaml
app:
  extensions:
    - entity-card:cloud-resources/neighborhood
```

It shows at most 10 neighbors, and says how many there are. The account isn't
one of them. `account` and `network` resources don't have the card, as they have
a [topology](#topology).

## Account page and vendor filter

| Extension                                | Shows                                                                                                                                                                                                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `entity-content:cloud-resources/account` | A **Resources** tab on `account` resources. It lists the account's resources (`hasPart`) grouped by type, filterable by vendor, region and environment, with breadcrumbs from the top-level account (following `parent`) and the child accounts. |
| `catalog-filter:cloud-resources/vendor`  | A **Vendor** filter in the catalog index sidebar, on `spec.vendor`.                                                                                                                                                                              |

Certificates that have expired, or expire within 30 days, are flagged in the
account tab and on the certificate details card.

The catalog index has no extension point for adding columns in the new frontend
system, so there is no vendor column there; use the filter, or the account tab.

## Topology

![The topology of a network: its zones and subnets, what runs in them, and two peered networks](https://raw.githubusercontent.com/beverts312/backstage-v2/main/plugins/cloud-resources/docs/topology.png)

`entity-content:cloud-resources/topology` is a **Topology** tab on `network` and
`account` resources. It draws accounts, networks, zones and subnets around the
resources in them, with the traffic between them, peered networks and flags such
as public access.

Where a resource goes depends on its fields:

- With one `subnet`, or one of `subnets`, it goes in that subnet. With more, it
  goes in the zone or network that has them all, with a line to each.
- With only a `network`, it goes in the network.
- Gateways, CDNs, DNS, API gateways and external load balancers go next to the
  network, unless they have a subnet.
- A `container-service` without a network of its own goes where its `cluster` is.
- The rest goes in **Not in a network**, in its account.

Filter by vendor, region or environment. At most 200 resources are shown.

## System diagram

![The diagram of a system: a load balancer, its components, the services they run as, and the topic and data stores those use](https://raw.githubusercontent.com/beverts312/backstage-v2/main/plugins/cloud-resources/docs/diagram.png)

`entity-content:cloud-resources/diagram` is a **Diagram** tab on cloud resources,
and on systems and components that may use some. It follows traffic, events and
dependencies from the entity, and puts what it finds in layers: ingress, systems
and components, compute, messaging, data and security.

- Pick how many steps to go from the entity.
- Security resources, such as keys and identities, are only counted until you turn
  on **Show security resources**. What an identity can access has the level on its line.
- Accounts, networks and subnets are left out, as the topology shows them.
- A shared key or network isn't followed to everything else that uses it.

The tab also shows on a system whose components turn out to use no cloud
resources, and then says so. Whether to show a tab is decided from the entity
alone, which doesn't have what its components use.

## Using a diagram

Pick which connections to show, and point at a resource for its details. Zoom
with the buttons, by pinching, with Ctrl or Cmd and the wheel, or with + and -.
Everything is also there as a list, and can be downloaded as SVG or PNG.

See [how diagrams are drawn](docs/diagram-rendering.md) for why it works this way.

## Development

Run `yarn start` in this package to serve the plugin on its own, with `yarn start`
in `packages/dev-backend` alongside for example resources. The `storefront`
system and `storefront-vpc` network have the most to draw.
