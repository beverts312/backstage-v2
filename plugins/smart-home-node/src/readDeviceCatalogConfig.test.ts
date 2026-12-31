import { ConfigReader } from '@backstage/config';
import { readDeviceCatalogConfig } from './readDeviceCatalogConfig';

const read = (catalog?: object) =>
  readDeviceCatalogConfig(
    new ConfigReader(catalog ? { acme: { catalog } } : {}),
    'acme.catalog',
  );

describe('readDeviceCatalogConfig', () => {
  it('has defaults', () => {
    expect(read()).toEqual({
      owner: 'group:default/unknown',
      schedule: { frequency: { minutes: 10 }, timeout: { minutes: 1 } },
    });
  });

  it('asks less often for a vendor that needs it', () => {
    const { schedule } = readDeviceCatalogConfig(
      new ConfigReader({}),
      'acme.catalog',
      { defaultFrequency: { minutes: 30 } },
    );
    expect(schedule).toEqual({
      frequency: { minutes: 30 },
      timeout: { minutes: 1 },
    });
  });

  it('reads the owner and schedule', () => {
    expect(
      read({
        owner: 'user:me',
        schedule: { frequency: { hours: 1 }, timeout: { minutes: 2 } },
      }),
    ).toEqual({
      owner: 'user:default/me',
      schedule: expect.objectContaining({ frequency: { hours: 1 } }),
    });
  });

  it('names the setting that is wrong', () => {
    expect(() => read({ owner: 'group:' })).toThrow(/acme\.catalog\.owner/);
  });
});
