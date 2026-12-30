import { ConfigReader } from '@backstage/config';
import { readRingConfig } from './config';

const APP = {
  clientId: 'client',
  clientSecret: 'secret',
  hmacKey: 'hmac',
  tokenKey: 'k'.repeat(32),
};
const read = (ring?: object) =>
  readRingConfig(new ConfigReader({ ...(ring && { ring: ring as any }) }));

describe('readRingConfig', () => {
  it('is off without an app', () => {
    expect(read()).toBeUndefined();
    expect(read({ clientId: ' ', admins: [] })).toBeUndefined();
  });

  it('reads an app', () => {
    expect(read(APP)).toEqual(APP);
    expect(read({ ...APP, apiUrl: 'http://localhost:1/ring/' })).toEqual({
      ...APP,
      apiUrl: 'http://localhost:1/ring',
    });
  });

  it('refuses half an app', () => {
    expect(() => read({ clientId: 'client', hmacKey: 'hmac' })).toThrow(
      'Invalid config at ring: clientSecret, tokenKey must be set too',
    );
  });

  it('refuses a short key, without showing it', () => {
    expect(() => read({ ...APP, tokenKey: 'hunter2' })).toThrow(
      'Invalid config at ring.tokenKey: it must have at least 32 characters',
    );
  });

  it.each([
    'nowhere',
    'http://ring.example',
    'https://a:b@ring.example',
    'ftp://localhost',
  ])('refuses the URL %s', apiUrl => {
    expect(() => read({ ...APP, apiUrl })).toThrow(/ring\.apiUrl/);
  });
});
