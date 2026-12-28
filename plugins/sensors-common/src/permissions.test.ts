import { sensorsPermissions } from './permissions';

describe('sensorsPermissions', () => {
  it('defines a basic permission to read', () => {
    expect(
      sensorsPermissions.map(p => [p.name, p.type, p.attributes.action]),
    ).toEqual([['sensors.reading.read', 'basic', 'read']]);
  });
});
