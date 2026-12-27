import { ConfigReader } from '@backstage/config';
import { readGoveeConfig } from './config';

const read = (govee: object) =>
  readGoveeConfig(new ConfigReader({ govee } as any));

describe('readGoveeConfig', () => {
  it('needs no config', () => {
    expect(readGoveeConfig(new ConfigReader({}))).toBeUndefined();
    expect(read({ apiUrl: 'https://example.com' })).toBeUndefined();
  });

  it('uses the real API by default', () => {
    expect(read({ apiKey: 'key' })).toEqual({
      apiKey: 'key',
      apiUrl: 'https://openapi.api.govee.com',
    });
  });

  it('allows http for this machine', () => {
    expect(
      read({ apiKey: 'key', apiUrl: 'http://localhost:7007/fake/' })?.apiUrl,
    ).toBe('http://localhost:7007/fake');
  });

  it.each([
    [{ apiUrl: 'nope' }, /not a URL/],
    [{ apiUrl: 'http://example.com' }, /only allowed for this machine/],
    [{ apiUrl: 'ftp://example.com' }, /must be an https URL/],
    [{ apiUrl: 'https://user:pass@example.com' }, /must be an https URL/],
  ])('rejects %j', (change, message) => {
    expect(() => read({ apiKey: 'key', ...change })).toThrow(message);
  });

  it('rejects a key that cannot be sent, without quoting it', () => {
    expect(() => read({ apiKey: 'secret\nkey' })).toThrow(
      /^Invalid config at govee.apiKey: it has characters that no API key has$/,
    );
  });
});
