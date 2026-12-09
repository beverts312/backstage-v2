---
'@beverts312/backstage-plugin-rss': minor
'@beverts312/backstage-plugin-rss-backend': minor
'@beverts312/backstage-plugin-rss-common': minor
---

Add the RSS plugin: a news page and a home page widget that show the RSS 2.0 and Atom feeds listed under `rss.feeds`. The backend fetches each feed from a fixed config list only, refuses non-public addresses, sanitizes summaries, caches the items and serves the last cached items when a refresh fails.
