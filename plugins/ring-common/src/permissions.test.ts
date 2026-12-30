import { ringPermissions } from './permissions';

describe('ringPermissions', () => {
  it('defines basic permissions', () => {
    expect(
      ringPermissions.map(p => [p.name, p.type, p.attributes.action]),
    ).toEqual([
      ['ring.event.read', 'basic', 'read'],
      ['ring.media.read', 'basic', 'read'],
      ['ring.recording.export', 'basic', undefined],
      ['ring.account.manage', 'basic', 'update'],
    ]);
  });
});
