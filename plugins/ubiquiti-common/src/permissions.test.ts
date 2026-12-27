import { ubiquitiPermissions } from './permissions';

describe('ubiquitiPermissions', () => {
  it('defines basic permissions to see devices, see and import clients, and associate entities', () => {
    expect(
      ubiquitiPermissions.map(p => [p.name, p.type, p.attributes.action]),
    ).toEqual([
      ['ubiquiti.device.read', 'basic', 'read'],
      ['ubiquiti.client.read', 'basic', 'read'],
      ['ubiquiti.client.import', 'basic', 'create'],
      ['ubiquiti.client.import-direct', 'basic', 'create'],
      ['ubiquiti.entity.associate', 'basic', 'update'],
    ]);
  });
});
