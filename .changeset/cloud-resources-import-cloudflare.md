---
'@beverts312/backstage-plugin-cloud-resources-import-cloudflare': minor
'@beverts312/backstage-plugin-cloud-resources-import': minor
---

Add `cloud-resources-import-cloudflare`, the Cloudflare provider for the importer. It discovers accounts, zones, R2 buckets, D1 databases, Queues and Workers in each account, with dead letter queues and Workers' queue triggers, using a read-only API token.

When a new resource's entity name is taken, the importer now adds its type before falling back to a hash, so an `orders` database and an `orders` queue in one account become `prod-orders` and `prod-orders-queue`.
