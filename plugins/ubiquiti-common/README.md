# ubiquiti-common

Shared contract for the Ubiquiti UniFi plugins.

- **Types**: `UbiquitiSite`, `UbiquitiDevice` (a router, switch or access
  point) and `UbiquitiClient`. Each names its site with a `UbiquitiSiteRef`:
  the console's name in config, and the site's internal reference, which stays
  the same when the site is renamed.
- **`getUbiquitiDeviceType`**: what a device mainly is, from its UniFi
  features. A router with a built-in switch and Wi-Fi is a router, and an
  access point with switch ports is an access point.
- **`normalizeMacAddress`**: use it before comparing MAC addresses.
- **Annotations**: `ubiquiti.beverts312.io/site` for the site an entity belongs
  to, and `ubiquiti.beverts312.io/client-mac` for the client it stands for.

To read a network from a backend plugin, see
[ubiquiti-node](../ubiquiti-node/README.md).
