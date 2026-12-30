---
'@beverts312/backstage-plugin-sensors': minor
'@beverts312/backstage-plugin-sensors-backend': minor
'@beverts312/backstage-plugin-sensors-common': minor
'@beverts312/backstage-plugin-sensors-node': minor
---

Add two measures: `contact`, whether a door or window is open, and `leak`, whether there is a water leak. The sensor card shows them, and `summarizeRoom` summarizes them. Floor plans don't show them yet. Code that handles every `Measure`, such as a `Record<Measure, …>`, has to add them.
