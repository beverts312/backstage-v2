# security-common

Shared contract for the Security plugin.

- **Permissions**: `security.policy.read`, `security.policy.manage`,
  `security.finding.read`, `security.exemption.request`,
  `security.exemption.approve` and `security.report.create`, and
  `securityPermissions`.
  [security-backend](../security-backend/README.md#permissions) explains them.
- **Policies**: `policyIdSchema` and `policyContentSchema` validate them,
  `POLICY_STATE_CHANGES` has the states each state can change to, and
  `policyAcceptsResults` says whether a state takes results.
- **Reports**: `reportSchema` validates them, so a scanner can check its own
  before it sends them.
- **Frameworks**: `frameworkContentSchema` validates them, and `controlStatus`
  decides the status of a control.
- **Import**: `bundlePolicySchema` and `bundleFrameworkSchema` validate what is in
  a file.
- **Exemptions**: `exemptionRequestSchema` and `exemptionCommentSchema` validate
  requests and decisions.
- **Compliance**: `policyAppliesTo`, `policyStatus` and `complianceOf` are the
  rules in [security-backend](../security-backend/README.md#compliance).
- **API client**: `DefaultApiClient`, generated from the spec in
  [security-backend](../security-backend/README.md). Run `yarn generate` there
  after changing it.

These permissions only do something where they are checked, which is in
security-backend. A policy that allows everything by default, as Backstage's own
does, gives them to everyone who is signed in.
