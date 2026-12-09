import { calendarPermissions } from './permissions';

describe('calendarPermissions', () => {
  it('defines the calendar permissions', () => {
    expect(calendarPermissions.map(p => [p.name, p.attributes.action])).toEqual(
      [
        ['calendar.event.read', 'read'],
        ['calendar.event.create', 'create'],
        ['calendar.event.update', 'update'],
        ['calendar.event.delete', 'delete'],
      ],
    );
  });

  it('defines only basic permissions', () => {
    for (const permission of calendarPermissions) {
      expect(permission.type).toBe('basic');
    }
  });
});
