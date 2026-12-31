---
'@beverts312/backstage-plugin-protect-node': minor
'@beverts312/backstage-plugin-catalog-backend-module-protect': minor
---

Add a service for backend plugins that read UniFi Protect: the sensors, cameras and floodlights of a console with their live state, and snapshots of cameras. `FakeProtectConsole`, in `testUtils`, is a console for tests and local development. `catalog-backend-module-protect` adds the devices to the catalog. Nothing shows their state in Backstage yet.
