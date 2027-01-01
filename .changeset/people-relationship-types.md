---
'@beverts312/backstage-plugin-contacts': minor
'@beverts312/backstage-plugin-contacts-backend': minor
'@beverts312/backstage-plugin-contacts-common': minor
'@beverts312/backstage-plugin-catalog-backend-module-contacts': minor
---

**BREAKING**: There is a new type of relationship, `cousin`, and `partner` is gone. Change each `type: partner` to another one, such as `spouse`, before you update, as people who still have it are not valid.
