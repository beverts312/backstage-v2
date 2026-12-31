import { readConfig } from './config';

describe('readConfig', () => {
  const env = { GITHUB_TOKEN: 'token' };

  it('limits how many activities run at the same time', () => {
    expect(readConfig(env).jobs).toBe(5);
    expect(readConfig({ ...env, WORKER_JOBS: '' }).jobs).toBe(5);
    expect(readConfig({ ...env, WORKER_JOBS: '12' }).jobs).toBe(12);
  });

  it.each(['0', '-1', '1.5', '101', 'many'])(
    'rejects WORKER_JOBS=%s',
    WORKER_JOBS => {
      expect(() => readConfig({ ...env, WORKER_JOBS })).toThrow('WORKER_JOBS');
    },
  );
});
