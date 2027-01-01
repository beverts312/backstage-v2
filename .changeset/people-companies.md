---
'@beverts312/backstage-plugin-catalog-backend-module-contacts': minor
'@beverts312/backstage-plugin-contacts': minor
'@beverts312/backstage-plugin-contacts-backend': minor
'@beverts312/backstage-plugin-contacts-common': minor
---

There is a new kind of entity, `Company`. Users have `spec.companies`, with when they were at each, and a colleague has `details`, with the companies where they worked together, how and when. The form has both, and a company's page shows who works or worked there. `PUT /people/{name}` and the others that take the fields of a person now require `companies`.
