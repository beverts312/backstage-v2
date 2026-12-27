import { ConfigReader } from '@backstage/config';
import { readGoveeCatalogConfig } from './config';

const read = (catalog?: object) =>
  readGoveeCatalogConfig(new ConfigReader({ govee: { catalog } as any }));

describe('readGoveeCatalogConfig', () => {
  it('has defaults', () => {
    expect(readGoveeCatalogConfig(new ConfigReader({}))).toEqual({
      owner: 'group:default/unknown',
      schedule: { frequency: { minutes: 30 }, timeout: { minutes: 1 } },
    });
  });

  it('reads the owner and schedule', () => {
    const schedule = { frequency: { hours: 2 }, timeout: { minutes: 3 } };
    expect(read({ owner: 'home', schedule })).toMatchObject({
      owner: 'group:default/home',
      schedule,
    });
    expect(read({ owner: 'user:default/me' }).owner).toBe('user:default/me');
  });

  it('rejects an owner that is not a ref', () => {
    expect(() => read({ owner: 'group:' })).toThrow(/govee\.catalog\.owner/);
  });
});
