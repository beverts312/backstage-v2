import { ringPermissions } from './permissions';

describe('ringPermissions', () => {
  it('defines basic permissions', () => {
    expect(
      ringPermissions.map(p => [p.name, p.type, p.attributes.action]),
    ).toEqual([
      ['ring.recording.export', 'basic', undefined],
      ['ring.account.manage', 'basic', 'update'],
    ]);
  });
});
