---
'@beverts312/backstage-plugin-security': minor
'@beverts312/backstage-plugin-security-backend': minor
'@beverts312/backstage-plugin-security-common': minor
---

Add `/security/vulnerabilities`, with each open CVE once: its highest severity, how
many entities have it and whether there is a fix. Every CVE ID links to a page with
what each source says about it, the applications that it affects, and the packages
and versions. The overview counts CVEs by severity.

The API has `GET /vulnerabilities` and `GET /vulnerabilities/{id}`, and
`SecurityApi` has `listVulnerabilities` and `getVulnerability`.
