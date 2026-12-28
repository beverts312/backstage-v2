import { temporalPermissions } from './permissions';

describe('temporalPermissions', () => {
  it('defines basic permissions to browse and to control schedules', () => {
    expect(
      temporalPermissions.map(p => [p.name, p.type, p.attributes.action]),
    ).toEqual([
      ['temporal.namespace.read', 'basic', 'read'],
      ['temporal.workflow.read', 'basic', 'read'],
      ['temporal.workflow.payload.read', 'basic', 'read'],
      ['temporal.schedule.read', 'basic', 'read'],
      ['temporal.schedule.control', 'basic', 'update'],
    ]);
  });
});
