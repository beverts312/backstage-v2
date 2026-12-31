import { ConfigReader } from '@backstage/config';
import { readStaleAfterMs } from './config';

const read = (smartHome: object) =>
  readStaleAfterMs(new ConfigReader({ smartHome } as any));

describe('readStaleAfterMs', () => {
  it('is 2 hours by default', () => {
    expect(readStaleAfterMs(new ConfigReader({}))).toBe(2 * 60 * 60_000);
    expect(read({ staleAfter: { minutes: 90 } })).toBe(90 * 60_000);
  });

  it('refuses a limit that makes everything stale', () => {
    expect(() => read({ staleAfter: { minutes: 0 } })).toThrow(
      /smartHome\.staleAfter/,
    );
  });
});
