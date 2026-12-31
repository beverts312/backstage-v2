import {
  DEVICE_CONTROL_PERMISSIONS,
  DEVICE_READ_PERMISSIONS,
  smartHomePermissions,
} from './permissions';

describe('smartHomePermissions', () => {
  it('defines basic permissions by capability', () => {
    expect(
      smartHomePermissions.map(p => [p.name, p.type, p.attributes.action]),
    ).toEqual([
      ['smart-home.light.read', 'basic', 'read'],
      ['smart-home.light.control', 'basic', 'update'],
      ['smart-home.switch.read', 'basic', 'read'],
      ['smart-home.switch.control', 'basic', 'update'],
      ['smart-home.thermostat.read', 'basic', 'read'],
      ['smart-home.thermostat.control', 'basic', 'update'],
      ['smart-home.sensor.read', 'basic', 'read'],
      ['smart-home.camera.read', 'basic', 'read'],
      ['smart-home.camera.view', 'basic', 'read'],
    ]);
  });

  it('has the one for each capability', () => {
    for (const [capability, { name }] of Object.entries(
      DEVICE_READ_PERMISSIONS,
    )) {
      expect(name).toBe(`smart-home.${capability}.read`);
    }
    for (const [capability, { name }] of Object.entries(
      DEVICE_CONTROL_PERMISSIONS,
    )) {
      expect(name).toBe(`smart-home.${capability}.control`);
    }
  });
});
