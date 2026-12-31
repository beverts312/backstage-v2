# @beverts312/backstage-plugin-search-backend-module-security

## 0.1.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-security-common@0.1.1

## 0.1.0

### Minor Changes

- [#380](https://github.com/beverts312/backstage-v2/pull/380) [`dd92c0e`](https://github.com/beverts312/backstage-v2/commit/dd92c0e8d8f034dfb8eb2503c1b234cbc44a7a7a) Thanks [@beverts312](https://github.com/beverts312)! - Security policies can be found with Backstage's search. Findings and CVEs are never
  indexed. The new `search-backend-module-security` indexes the policies, the frontend
  has the search result item and the result type, and `GET /policies` has
  `withDescription`.

  The README has a guide from making a token to a finding on an entity page, and the
  backend's has an example for GitHub Actions.

### Patch Changes

- Updated dependencies [[`dc23cd5`](https://github.com/beverts312/backstage-v2/commit/dc23cd58b0da7e311074947d6f172e7874285c0f), [`253f66e`](https://github.com/beverts312/backstage-v2/commit/253f66e972bc9c5ca156fc2bcc53686a6dd02aad), [`2b7dff7`](https://github.com/beverts312/backstage-v2/commit/2b7dff7ed2fbb69a44009fdd0bbe861b8a7f30cd), [`cb0193f`](https://github.com/beverts312/backstage-v2/commit/cb0193f3b0324a37e0967df4522a187440607722), [`edb171e`](https://github.com/beverts312/backstage-v2/commit/edb171e9d9a9a2327556ede2e4dfccbda53bda99), [`76eaefa`](https://github.com/beverts312/backstage-v2/commit/76eaefa3085c7f878a5bb5f131a52af336baee58), [`f0339ff`](https://github.com/beverts312/backstage-v2/commit/f0339ff0e02f295ea066cb35c8c3ad3262c947af), [`d444b67`](https://github.com/beverts312/backstage-v2/commit/d444b679f19e9ddb86dcde7a6fb145cdb5919942), [`db5daf2`](https://github.com/beverts312/backstage-v2/commit/db5daf2c70765cef1fc184e43164f43cbd62011e), [`4a30549`](https://github.com/beverts312/backstage-v2/commit/4a30549d8a62cd75e7be552e1b9478b61f15e174), [`c55f695`](https://github.com/beverts312/backstage-v2/commit/c55f6957cc730106a023851eb8752021f0a5c76c), [`dd92c0e`](https://github.com/beverts312/backstage-v2/commit/dd92c0e8d8f034dfb8eb2503c1b234cbc44a7a7a), [`438b019`](https://github.com/beverts312/backstage-v2/commit/438b01930cdf9ff55a989131e45c9d81999f464c)]:
  - @beverts312/backstage-plugin-security-common@0.1.0
