import { ConfigReader } from '@backstage/config';
import { readUbiquitiCatalogConfig } from './config';

const read = (catalog?: object) =>
  readUbiquitiCatalogConfig(new ConfigReader({ ubiquiti: { catalog } as any }));

describe('readUbiquitiCatalogConfig', () => {
  it('has defaults', () => {
    expect(readUbiquitiCatalogConfig(new ConfigReader({}))).toEqual({
      owner: 'group:default/unknown',
      schedule: {
        frequency: { minutes: 30 },
        timeout: { minutes: 2 },
        scope: 'local',
      },
      associationsSchedule: {
        frequency: { minutes: 5 },
        timeout: { minutes: 2 },
        scope: 'local',
      },
    });
  });

  it('reads the owner and schedules', () => {
    const schedule = { frequency: { hours: 2 }, timeout: { minutes: 3 } };
    expect(
      read({ owner: 'home', schedule, associationsSchedule: schedule }),
    ).toMatchObject({
      owner: 'group:default/home',
      schedule,
      associationsSchedule: schedule,
    });
  });

  it('rejects an owner that is not a ref', () => {
    expect(() => read({ owner: 'group:' })).toThrow(/ubiquiti\.catalog\.owner/);
  });
});
