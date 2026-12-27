import { huePermissions } from './permissions';

describe('huePermissions', () => {
  it('defines basic permissions to read and control', () => {
    expect(
      huePermissions.map(p => [p.name, p.type, p.attributes.action]),
    ).toEqual([
      ['hue.state.read', 'basic', 'read'],
      ['hue.state.control', 'basic', 'update'],
    ]);
  });
});
