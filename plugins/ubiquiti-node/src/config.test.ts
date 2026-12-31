import { ConfigReader } from '@backstage/config';
import { issueCertificate } from './__testUtils__/certificates';
import {
  readUbiquitiConfig,
  readUbiquitiConsoleConfig,
  readUbiquitiConsoleEntry,
} from './config';

const { cert } = issueCertificate('unifi.local');
const home = {
  name: 'home',
  host: '192.0.2.1',
  certificate: cert,
  apiKey: 'key',
};
const read = (...consoles: object[]) =>
  readUbiquitiConfig(new ConfigReader({ ubiquiti: { consoles } } as any));

describe('readUbiquitiConfig', () => {
  it('needs no config', () => {
    expect(readUbiquitiConfig(new ConfigReader({}))).toEqual([]);
    expect(readUbiquitiConfig(new ConfigReader({ ubiquiti: {} }))).toEqual([]);
  });

  it('reads a console', () => {
    expect(read(home)).toEqual([
      {
        name: 'home',
        url: 'https://192.0.2.1',
        certificate: expect.stringContaining('BEGIN CERTIFICATE'),
        apiKey: 'key',
      },
    ]);
  });

  it('allows http for this machine', () => {
    expect(
      read({ ...home, host: 'http://localhost:7007/fixtures/unifi/' })[0].url,
    ).toBe('http://localhost:7007/fixtures/unifi');
  });

  it.each([
    [{ name: 'My Home' }, /ubiquiti.consoles\[0\].name/],
    [{ host: 'http://192.0.2.1' }, /only allowed for this machine/],
    [{ host: 'http://localhost.example.com' }, /only allowed for this machine/],
    [{ host: 'ftp://192.0.2.1' }, /must be only a host/],
    [{ host: 'user:pass@192.0.2.1' }, /must be only a host/],
    [{ host: 'not a host' }, /not a host/],
    [{ certificate: 'nope' }, /not a PEM certificate/],
    [{ apiKey: undefined }, /apiKey/],
    [{ apiKey: 'two\nlines' }, /apiKey: not an API key$/],
  ])('rejects %j', (change, message) => {
    expect(() => read({ ...home, ...change })).toThrow(message);
  });

  it('rejects two consoles with one name', () => {
    expect(() => read(home, home)).toThrow(/listed twice/);
  });
});

describe('readUbiquitiConsoleConfig', () => {
  const config = new ConfigReader({ ubiquiti: { consoles: [home] } });

  it('finds a console by its name', () => {
    expect(readUbiquitiConsoleConfig(config, 'home')).toEqual(read(home)[0]);
    expect(readUbiquitiConsoleConfig(config, 'cabin')).toBeUndefined();
    expect(
      readUbiquitiConsoleConfig(new ConfigReader({}), 'home'),
    ).toBeUndefined();
  });

  it('can use another API key', () => {
    const path = 'protect.consoles[0].apiKey';
    expect(
      readUbiquitiConsoleConfig(config, 'home', {
        apiKey: { value: 'other\n', path },
      }),
    ).toEqual({ ...read(home)[0], apiKey: 'other' });
    expect(() =>
      readUbiquitiConsoleConfig(config, 'home', {
        apiKey: { value: 'two\nlines', path },
      }),
    ).toThrow(/protect.consoles\[0\].apiKey: not an API key$/);
  });
});

describe('readUbiquitiConsoleEntry', () => {
  it('names where a mistake is', () => {
    const path = 'protect.consoles[1]';
    expect(readUbiquitiConsoleEntry(new ConfigReader(home), path)).toEqual(
      read(home)[0],
    );
    expect(() =>
      readUbiquitiConsoleEntry(new ConfigReader({ ...home, host: '?' }), path),
    ).toThrow(/protect.consoles\[1\].host/);
  });
});
