import { kasaPermissions } from './permissions';

describe('kasaPermissions', () => {
  it('defines basic permissions to read and control', () => {
    expect(
      kasaPermissions.map(p => [p.name, p.type, p.attributes.action]),
    ).toEqual([
      ['kasa.state.read', 'basic', 'read'],
      ['kasa.state.control', 'basic', 'update'],
    ]);
  });
});
