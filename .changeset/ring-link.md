---
'@beverts312/backstage-plugin-ring': minor
'@beverts312/backstage-plugin-ring-backend': minor
'@beverts312/backstage-plugin-ring-common': minor
'@beverts312/backstage-plugin-ring-node': minor
---

Link a Ring account. `ring-backend` takes the code that Ring sends, keeps the tokens encrypted in its
database, and receives Ring's webhooks. `ring` has the page that Ring opens, where an admin links the
account, and `/ring`, where they can unlink it.
