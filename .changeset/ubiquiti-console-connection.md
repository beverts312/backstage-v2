---
'@beverts312/backstage-plugin-ubiquiti-node': minor
---

Add `UbiquitiConsoleConnection`, with which other packages can read any application on a UniFi console: JSON, binary answers up to a size limit, and WebSockets, all with the same check of the console's certificate. `readUbiquitiConsoleConfig` gets the settings of a console in `ubiquiti.consoles` by its name. `NODE_TLS_REJECT_UNAUTHORIZED=0` no longer turns off the check of a console's certificate.
