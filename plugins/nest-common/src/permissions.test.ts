import { nestPermissions } from './permissions';

describe('nestPermissions', () => {
  it('defines basic permissions to read and control', () => {
    expect(
      nestPermissions.map(p => [p.name, p.type, p.attributes.action]),
    ).toEqual([
      ['nest.state.read', 'basic', 'read'],
      ['nest.state.control', 'basic', 'update'],
    ]);
  });
});
