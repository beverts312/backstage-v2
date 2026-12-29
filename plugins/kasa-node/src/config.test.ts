import { ConfigReader } from '@backstage/config';
import { readPollIntervalMs } from './config';

const read = (pollInterval?: object) =>
  readPollIntervalMs(
    new ConfigReader(pollInterval ? { kasa: { pollInterval } as any } : {}),
  );

describe('readPollIntervalMs', () => {
  it('has a default', () => {
    expect(read()).toBe(10_000);
    expect(read({ seconds: 30 })).toBe(30_000);
  });

  it.each([{ seconds: 1 }, { hours: 2 }])('rejects %j', interval => {
    expect(() => read(interval)).toThrow(/from 2 seconds/);
  });
});
