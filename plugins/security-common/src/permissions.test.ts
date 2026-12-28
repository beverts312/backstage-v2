import { securityPermissions } from './permissions';

describe('securityPermissions', () => {
  it('has what is recorded about an entity as resource permissions', () => {
    expect(
      securityPermissions.map(p => [p.name, p.type, p.attributes.action]),
    ).toEqual([
      ['security.policy.read', 'basic', 'read'],
      ['security.policy.manage', 'basic', 'update'],
      ['security.finding.read', 'resource', 'read'],
      ['security.exemption.request', 'resource', 'create'],
      ['security.exemption.approve', 'basic', 'update'],
      ['security.report.create', 'basic', 'create'],
    ]);
  });
});
