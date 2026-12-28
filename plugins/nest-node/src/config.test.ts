import { ConfigReader } from '@backstage/config';
import { readNestConfig } from './config';

const ACCOUNT = {
  projectId: '00000000-0000-0000-0000-000000000000',
  clientId: 'client',
  clientSecret: 'very-secret',
  refreshToken: '1//token',
};
const read = (nest: object) =>
  readNestConfig(new ConfigReader({ nest } as any));

describe('readNestConfig', () => {
  it('needs no config', () => {
    expect(readNestConfig(new ConfigReader({}))).toBeUndefined();
    expect(read({ admins: [], limits: { maxCelsius: 25 } })).toBeUndefined();
  });

  it('has default limits', () => {
    expect(read(ACCOUNT)).toEqual({
      ...ACCOUNT,
      limits: { minCelsius: 10, maxCelsius: 30 },
    });
  });

  it('reads everything', () => {
    const events = {
      subscription: 'projects/home/subscriptions/nest',
      keyFile: 'local/key.json',
    };
    expect(
      read({
        ...ACCOUNT,
        events,
        limits: { minCelsius: 15 },
        apiUrl: 'http://localhost:7007/fake/',
      }),
    ).toEqual({
      ...ACCOUNT,
      events,
      limits: { minCelsius: 15, maxCelsius: 30 },
      apiUrl: 'http://localhost:7007/fake',
    });
  });

  it('names what is missing, without the secrets', () => {
    expect(() =>
      read({ projectId: 'project', clientSecret: 'very-secret' }),
    ).toThrow(
      /^Invalid config at nest: clientId, refreshToken must be set too$/,
    );
  });

  it.each([
    [{ projectId: 'enterprises/x' }, /nest.projectId/],
    [{ limits: { minCelsius: 30 } }, /minCelsius must be lower/],
    [{ events: { subscription: 'nest-events' } }, /must look like projects/],
    [{ apiUrl: 'nope' }, /not a URL/],
    [{ apiUrl: 'http://example.com' }, /only allowed for this machine/],
    [{ apiUrl: 'https://user:pass@example.com' }, /must be an https URL/],
  ])('rejects %j', (change, message) => {
    expect(() => read({ ...ACCOUNT, ...change })).toThrow(message);
  });
});
