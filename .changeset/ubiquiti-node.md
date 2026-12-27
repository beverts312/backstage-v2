---
'@beverts312/backstage-plugin-ubiquiti-common': minor
'@beverts312/backstage-plugin-ubiquiti-node': minor
---

Add `ubiquiti-common` and `ubiquiti-node`, the base of a Ubiquiti UniFi plugin. `ubiquitiServiceRef` lists the sites of each console in `ubiquiti.consoles`, their routers, switches and access points, and the clients that are connected now. It only reads from the console, over its local API, and always verifies the console's certificate.
