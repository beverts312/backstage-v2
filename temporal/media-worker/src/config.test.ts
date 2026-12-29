import { readConfig } from './config';

const needed = { BACKSTAGE_URL: 'http://b:7007/', BACKSTAGE_TOKEN: 't' };

describe('readConfig', () => {
  it('needs only Backstage', () => {
    expect(readConfig(needed)).toMatchObject({
      ...{ backstageUrl: 'http://b:7007', taskQueue: 'media', jobs: 1 },
    });
  });

  it.each([
    [{ BACKSTAGE_URL: '' }, 'BACKSTAGE_URL'],
    [{ BACKSTAGE_TOKEN: undefined }, 'BACKSTAGE_TOKEN'],
    [{ MEDIA_JOBS: '1.5' }, 'MEDIA_JOBS'],
    [{ MEDIA_TIMEOUT_MINUTES: '0' }, 'MEDIA_TIMEOUT_MINUTES'],
  ])('refuses %j', (env, message) => {
    expect(() => readConfig({ ...needed, ...env })).toThrow(message);
  });
});
