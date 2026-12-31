---
'@beverts312/backstage-plugin-ubiquiti-node': minor
---

Add `readUbiquitiConsoleEntry`, which reads a console from another place in config than `ubiquiti.consoles`. When a console answers with an error, `UbiquitiConsoleConnection` throws a `UbiquitiAnswerError` with its `status`.
