import { ConfigReader } from '@backstage/config';
import { readKasaCatalogConfig } from './config';

const read = (catalog?: object) =>
  readKasaCatalogConfig(new ConfigReader({ kasa: { catalog } as any }));

describe('readKasaCatalogConfig', () => {
  it('has defaults', () => {
    expect(readKasaCatalogConfig(new ConfigReader({}))).toEqual({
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
    expect(() => read({ owner: 'group:' })).toThrow(/kasa\.catalog\.owner/);
  });
});
