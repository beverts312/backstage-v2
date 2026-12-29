---
'@beverts312/backstage-plugin-search-backend-module-security': minor
'@beverts312/backstage-plugin-security': minor
'@beverts312/backstage-plugin-security-backend': minor
'@beverts312/backstage-plugin-security-common': minor
---

Security policies can be found with Backstage's search. Findings and CVEs are never
indexed. The new `search-backend-module-security` indexes the policies, the frontend
has the search result item and the result type, and `GET /policies` has
`withDescription`.

The README has a guide from making a token to a finding on an entity page, and the
backend's has an example for GitHub Actions.
