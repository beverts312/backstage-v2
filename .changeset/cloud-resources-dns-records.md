---
'@beverts312/backstage-plugin-cloud-resources-common': minor
'@beverts312/backstage-plugin-catalog-backend-module-cloud-resources': minor
'@beverts312/backstage-plugin-cloud-resources': minor
'@beverts312/backstage-plugin-cloud-resources-import': minor
'@beverts312/backstage-plugin-cloud-resources-import-aws': minor
'@beverts312/backstage-plugin-cloud-resources-import-cloudflare': minor
---

Add the `dns-record` cloud resource type, and import DNS records from Route 53 and Cloudflare.

- `dns-record`: `dnsZone`, `domain`, `recordType`, `values[]`, `ttl`, `proxied`, `routingPolicy` and `targets[]`. A record `dependsOn` its zone and its targets. Records with the same name and type are one resource.
- The AWS and Cloudflare providers import records when a source lists `dns-record` in `types`. A Cloudflare token needs DNS Read for it, and an AWS role of your own needs `route53:ListResourceRecordSets`.
- The importer sets the `targets` of `A`, `AAAA` and `CNAME` records by matching their host names with the `dnsName`, `endpoint` and `domains` of other resources, including resources of other vendors that are already in the entity repo.
