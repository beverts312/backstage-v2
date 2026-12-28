---
'@beverts312/backstage-plugin-security': minor
'@beverts312/backstage-plugin-security-backend': minor
'@beverts312/backstage-plugin-security-common': minor
---

Request exemptions from a failing policy or CVE on the Security tab of an entity,
and approve, reject or revoke them there or on the new `/security/exemptions`
page. An exemption has a reason and an end, and starts and ends by itself.

Exempt failures have the status `exempt`. Exempt CVEs and findings are no longer
in the counts by severity: `PostureSummary` has them in `exemptVulnerabilities`,
and `Overview` in `exemptVulnerabilities` and `exemptFindings`. Findings have
`exemptUntil`, and `GET /findings` has the filter `exempt`.

`security.exemptions.maxDuration` sets the longest that one can last, which is a
year by default.
