import { calendarPlugin } from './plugin';

describe('calendarPlugin', () => {
  it('has the calendar plugin id', () => {
    expect(calendarPlugin.pluginId).toBe('calendar');
  });
});
