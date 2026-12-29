import { readConfig } from './config';

it('reads settings, with defaults', () => {
  expect(readConfig({})).toMatchObject({
    temporalAddress: 'localhost:7233',
    taskQueue: 'media',
    jobs: 1,
    timeoutMs: 21_600_000,
    maxOutputBytes: 10e9,
  });
  expect(
    readConfig({ MEDIA_JOBS: '2', MEDIA_TIMEOUT_MINUTES: '0.5' }),
  ).toMatchObject({ jobs: 2, timeoutMs: 30_000 });
});

it.each([
  { MEDIA_JOBS: '0' },
  { MEDIA_JOBS: '1.5' },
  { MEDIA_TIMEOUT_MINUTES: 'long' },
  { MEDIA_TIMEOUT_MINUTES: '1440' },
  { MEDIA_MAX_OUTPUT_GB: '-1' },
])('refuses %j', env => {
  expect(() => readConfig(env)).toThrow(Object.keys(env)[0]);
});
