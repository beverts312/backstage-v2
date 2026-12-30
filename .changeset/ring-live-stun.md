---
'@beverts312/backstage-plugin-ring': patch
---

Live video asks a STUN server for the browser's public address, which `ring.live.stunServers` sets, waits longer for
cameras with a battery, and says how far it came if it can't connect.
