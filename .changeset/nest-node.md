---
'@beverts312/backstage-plugin-nest-common': minor
'@beverts312/backstage-plugin-nest-node': minor
---

Add Nest libraries. `nest-node` gives backend plugins a `nestServiceRef` service
that lists the Nest thermostats of a Google account, reads their state, and
changes the temperature, mode and eco, through Google's official API and within
its limits. It follows changes made elsewhere through Pub/Sub. Its `testUtils`
export has a fake account. `nest-common` has the types, validation and
temperature units.
