import { ConfigReader } from '@backstage/config';
import { readSensorsConfig } from './config';

const read = (sensors?: object) =>
  readSensorsConfig(new ConfigReader(sensors ? ({ sensors } as any) : {}));

describe('readSensorsConfig', () => {
  it('tells nobody by default', () => {
    expect(read()).toEqual({ audience: [], staleAfterMs: 2 * 60 * 60_000 });
  });

  it('has each admin and reader once, as signals compares them', () => {
    expect(
      read({
        admins: ['group:default/Home'],
        readers: ['user:default/alice', 'group:default/home'],
        staleAfter: { minutes: 90 },
      }),
    ).toEqual({
      audience: ['group:default/home', 'user:default/alice'],
      staleAfterMs: 90 * 60_000,
    });
  });

  it('refuses a limit that makes everything stale', () => {
    expect(() => read({ staleAfter: { minutes: 0 } })).toThrow(
      /sensors\.staleAfter/,
    );
  });
});
