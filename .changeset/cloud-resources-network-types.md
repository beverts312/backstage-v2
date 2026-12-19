---
'@beverts312/backstage-plugin-cloud-resources-common': minor
'@beverts312/backstage-plugin-catalog-backend-module-cloud-resources': minor
'@beverts312/backstage-plugin-cloud-resources': minor
---

Add the `gateway`, `firewall` and `private-endpoint` cloud resource types.

- `gateway`: internet, NAT, VPN and transit gateways, with `gatewayType`, `networks[]`, `subnet` and `publicIps[]`.
- `firewall`: security groups, VPC firewall rules, network security groups and WAF rulesets, with `rules[]` and `appliesTo[]`. Each resource in `appliesTo[]` `dependsOn` the firewall, and gets a new `protects` edge kind.
- `private-endpoint`: PrivateLink, Private Service Connect and Azure private endpoints, with `service`, `subnet` and `dnsName`.

The vendor registry has AWS, Google Cloud, Azure and Cloudflare terms for the new types, and the details card shows their fields. Firewall rules are listed one per line.
