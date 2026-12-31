# @beverts312/backstage-plugin-security-backend

## 0.1.1

### Patch Changes

- [`d0bcdb3`](https://github.com/beverts312/backstage-v2/commit/d0bcdb3824e4c7e56ff4f198215263a4892fc79e) Thanks [@beverts312](https://github.com/beverts312)! - Update the README for where this repository keeps its access tokens.
- Updated dependencies []:
  - @beverts312/backstage-plugin-security-common@0.1.1

## 0.1.0

### Minor Changes

- [#301](https://github.com/beverts312/backstage-v2/pull/301) [`dc23cd5`](https://github.com/beverts312/backstage-v2/commit/dc23cd58b0da7e311074947d6f172e7874285c0f) Thanks [@beverts312](https://github.com/beverts312)! - Add `security-backend` and `security-common`, the start of a plugin to track
  security policies, findings and CVEs for catalog entities. They have its
  permissions, a rule for the owners of an entity, and its first database tables.

- [#305](https://github.com/beverts312/backstage-v2/pull/305) [`253f66e`](https://github.com/beverts312/backstage-v2/commit/253f66e972bc9c5ca156fc2bcc53686a6dd02aad) Thanks [@beverts312](https://github.com/beverts312)! - `security-backend` keeps a copy of catalog entities with their owners and
  applications, so owners can be given access, and can match the target of a
  report to one entity by its ref, external ID or GitHub repo.

- [#311](https://github.com/beverts312/backstage-v2/pull/311) [`2b7dff7`](https://github.com/beverts312/backstage-v2/commit/2b7dff7ed2fbb69a44009fdd0bbe861b8a7f30cd) Thanks [@beverts312](https://github.com/beverts312)! - Add `security`, a frontend plugin with a Security tab and a posture card for the
  entity pages of components, systems and resources. They show the status of each
  policy, open findings and CVEs, by part for systems and components. Users who may
  not see an entity's findings get neither.

- [#345](https://github.com/beverts312/backstage-v2/pull/345) [`cb0193f`](https://github.com/beverts312/backstage-v2/commit/cb0193f3b0324a37e0967df4522a187440607722) Thanks [@beverts312](https://github.com/beverts312)! - Request exemptions from a failing policy or CVE on the Security tab of an entity,
  and approve, reject or revoke them there or on the new `/security/exemptions`
  page. An exemption has a reason and an end, and starts and ends by itself.

  Exempt failures have the status `exempt`. Exempt CVEs and findings are no longer
  in the counts by severity: `PostureSummary` has them in `exemptVulnerabilities`,
  and `Overview` in `exemptVulnerabilities` and `exemptFindings`. Findings have
  `exemptUntil`, and `GET /findings` has the filter `exempt`.

  `security.exemptions.maxDuration` sets the longest that one can last, which is a
  year by default.

- [#377](https://github.com/beverts312/backstage-v2/pull/377) [`edb171e`](https://github.com/beverts312/backstage-v2/commit/edb171e9d9a9a2327556ede2e4dfccbda53bda99) Thanks [@beverts312](https://github.com/beverts312)! - Compliance frameworks, whose controls are mapped to policies. `/security/frameworks`
  shows how each control does, admins edit frameworks there, and the import takes
  them too.

  The API has `/frameworks`, `/framework-postures` and `GET /policies/{id}/controls`,
  and `SecurityApi` a method for each. The import bundle has an optional `frameworks`,
  and `controlStatus` decides the status of a control.

- [#348](https://github.com/beverts312/backstage-v2/pull/348) [`76eaefa`](https://github.com/beverts312/backstage-v2/commit/76eaefa3085c7f878a5bb5f131a52af336baee58) Thanks [@beverts312](https://github.com/beverts312)! - `/security` is now an overview: how many entities are compliant, open findings by
  severity, the worst systems, components and resources, and the oldest findings.
  Before, it went to the policies. Each number opens the list that it counts, on the
  new `/security/findings` and `/security/entities` pages, whose filters are in the
  URL.

  `GET /entities` lists how the entities that the caller may see do, worst first.
  `SecurityApi` has `getOverview` and `listEntities`.

- [#307](https://github.com/beverts312/backstage-v2/pull/307) [`f0339ff`](https://github.com/beverts312/backstage-v2/commit/f0339ff0e02f295ea066cb35c8c3ad3262c947af) Thanks [@beverts312](https://github.com/beverts312)! - Add the policy library API: list, create, edit, enable, disable and retire
  security policies. Every change keeps a revision and an audit event, and one
  that isn't based on the current revision is refused.

- [#340](https://github.com/beverts312/backstage-v2/pull/340) [`d444b67`](https://github.com/beverts312/backstage-v2/commit/d444b679f19e9ddb86dcde7a6fb145cdb5919942) Thanks [@beverts312](https://github.com/beverts312)! - Import security policies from a JSON or YAML file, on the new page
  `/security/policies` or through the API. A preview shows what changes, everything
  or nothing is saved, and policies that were edited since the last import are only
  overwritten if you say so.

- [#342](https://github.com/beverts312/backstage-v2/pull/342) [`db5daf2`](https://github.com/beverts312/backstage-v2/commit/db5daf2c70765cef1fc184e43164f43cbd62011e) Thanks [@beverts312](https://github.com/beverts312)! - Search and filter security policies on `/security/policies`, and open one to see
  what it requires, how to fix it, where it fails and its history. Admins can add,
  edit, enable, disable and retire policies there. The API has a new route with the
  categories in use, `GET /policy-categories`.

- [#310](https://github.com/beverts312/backstage-v2/pull/310) [`4a30549`](https://github.com/beverts312/backstage-v2/commit/4a30549d8a62cd75e7be552e1b9478b61f15e174) Thanks [@beverts312](https://github.com/beverts312)! - Add routes to read how entities and applications do on the enabled policies, all
  findings with filters and paging, and overview counts. They only use what the
  caller may see.

- [#308](https://github.com/beverts312/backstage-v2/pull/308) [`c55f695`](https://github.com/beverts312/backstage-v2/commit/c55f6957cc730106a023851eb8752021f0a5c76c) Thanks [@beverts312](https://github.com/beverts312)! - Add `POST /reports`, where scanners and CI jobs report policy results and
  vulnerabilities of an entity with an access token. Findings are opened, resolved
  and reopened by what each report has and leaves out.

- [#380](https://github.com/beverts312/backstage-v2/pull/380) [`dd92c0e`](https://github.com/beverts312/backstage-v2/commit/dd92c0e8d8f034dfb8eb2503c1b234cbc44a7a7a) Thanks [@beverts312](https://github.com/beverts312)! - Security policies can be found with Backstage's search. Findings and CVEs are never
  indexed. The new `search-backend-module-security` indexes the policies, the frontend
  has the search result item and the result type, and `GET /policies` has
  `withDescription`.

  The README has a guide from making a token to a finding on an entity page, and the
  backend's has an example for GitHub Actions.

- [#355](https://github.com/beverts312/backstage-v2/pull/355) [`438b019`](https://github.com/beverts312/backstage-v2/commit/438b01930cdf9ff55a989131e45c9d81999f464c) Thanks [@beverts312](https://github.com/beverts312)! - Add `/security/vulnerabilities`, with each open CVE once: its highest severity, how
  many entities have it and whether there is a fix. Every CVE ID links to a page with
  what each source says about it, the applications that it affects, and the packages
  and versions. The overview counts CVEs by severity.

  The API has `GET /vulnerabilities` and `GET /vulnerabilities/{id}`, and
  `SecurityApi` has `listVulnerabilities` and `getVulnerability`.

### Patch Changes

- Updated dependencies [[`dc23cd5`](https://github.com/beverts312/backstage-v2/commit/dc23cd58b0da7e311074947d6f172e7874285c0f), [`253f66e`](https://github.com/beverts312/backstage-v2/commit/253f66e972bc9c5ca156fc2bcc53686a6dd02aad), [`2b7dff7`](https://github.com/beverts312/backstage-v2/commit/2b7dff7ed2fbb69a44009fdd0bbe861b8a7f30cd), [`cb0193f`](https://github.com/beverts312/backstage-v2/commit/cb0193f3b0324a37e0967df4522a187440607722), [`edb171e`](https://github.com/beverts312/backstage-v2/commit/edb171e9d9a9a2327556ede2e4dfccbda53bda99), [`76eaefa`](https://github.com/beverts312/backstage-v2/commit/76eaefa3085c7f878a5bb5f131a52af336baee58), [`f0339ff`](https://github.com/beverts312/backstage-v2/commit/f0339ff0e02f295ea066cb35c8c3ad3262c947af), [`d444b67`](https://github.com/beverts312/backstage-v2/commit/d444b679f19e9ddb86dcde7a6fb145cdb5919942), [`db5daf2`](https://github.com/beverts312/backstage-v2/commit/db5daf2c70765cef1fc184e43164f43cbd62011e), [`4a30549`](https://github.com/beverts312/backstage-v2/commit/4a30549d8a62cd75e7be552e1b9478b61f15e174), [`c55f695`](https://github.com/beverts312/backstage-v2/commit/c55f6957cc730106a023851eb8752021f0a5c76c), [`dd92c0e`](https://github.com/beverts312/backstage-v2/commit/dd92c0e8d8f034dfb8eb2503c1b234cbc44a7a7a), [`438b019`](https://github.com/beverts312/backstage-v2/commit/438b01930cdf9ff55a989131e45c9d81999f464c)]:
  - @beverts312/backstage-plugin-security-common@0.1.0
