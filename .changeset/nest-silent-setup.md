---
'@beverts312/backstage-plugin-nest-node': patch
'@beverts312/backstage-plugin-nest': patch
---

Read thermostats every 30 seconds until the first event comes in, so that a topic Google sends nothing to doesn't leave them up to an hour old. Warn at startup when `nest.events` is set without an account.
