import { ConfigReader } from '@backstage/config';
import { readRingCatalogConfig } from './config';

const read = (catalog?: object) =>
  readRingCatalogConfig(new ConfigReader({ ring: { catalog } as any }));

describe('readRingCatalogConfig', () => {
  it('has defaults', () => {
    expect(readRingCatalogConfig(new ConfigReader({}))).toEqual({
      owner: 'group:default/unknown',
      schedule: { frequency: { minutes: 10 }, timeout: { minutes: 1 } },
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
    expect(() => read({ owner: 'group:' })).toThrow(/ring\.catalog\.owner/);
  });
});
