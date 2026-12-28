---
'@beverts312/backstage-plugin-cloud-resources-import': minor
'@beverts312/backstage-plugin-cloud-resources-import-aws': minor
'@beverts312/backstage-plugin-cloud-resources-import-google': minor
'@beverts312/backstage-plugin-cloud-resources-import-cloudflare': minor
---

Import gateways, firewalls, private endpoints, API gateways, streams, container services, warehouses and file systems.

- AWS and Google import all eight types, and Cloudflare imports the custom WAF rules of each zone as `firewall`. AWS also imports ECS clusters as `cluster`. FSx and Apigee are off unless a source sets `includeFsx` or `includeApigee`.
- Firewall rules are written in a fixed order, so the order an API returns them in never changes a file.
- An AWS role of your own needs the new actions in `READ_ONLY_POLICY`, and a Cloudflare token needs Zone WAF Read.
