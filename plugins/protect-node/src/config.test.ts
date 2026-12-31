import { ConfigReader } from '@backstage/config';
import { readProtectConfig } from './config';

const home = { name: 'home', host: '192.0.2.1', apiKey: 'network-key' };
const read = (...consoles: object[]) =>
  readProtectConfig(
    new ConfigReader({
      ubiquiti: { consoles: [home] },
      protect: { consoles },
    } as any),
  );

describe('readProtectConfig', () => {
  it('needs no config, and ignores consoles that are not listed', () => {
    expect(readProtectConfig(new ConfigReader({}))).toEqual([]);
    expect(read()).toEqual([]);
  });

  it('uses a console of ubiquiti.consoles, also with another key', () => {
    const settings = { name: 'home', url: 'https://192.0.2.1' };
    expect(read({ name: 'home' })).toEqual([
      { ...settings, apiKey: 'network-key' },
    ]);
    expect(read({ name: 'home', apiKey: 'protect-key' })).toEqual([
      { ...settings, apiKey: 'protect-key' },
    ]);
  });

  it('reads a console of its own', () => {
    expect(read({ name: 'cabin', host: '192.0.2.2', apiKey: 'key' })).toEqual([
      { name: 'cabin', url: 'https://192.0.2.2', apiKey: 'key' },
    ]);
  });

  it.each([
    [[{ name: 'cabin' }], /'cabin' is not in ubiquiti.consoles/],
    [[{ name: 'cabin', host: '192.0.2.2' }], /apiKey/],
    [[{ name: 'home', certificate: 'x' }], /only for a console with a host/],
    [[{ name: 'home', apiKey: 'a b' }], /protect.consoles\[0\].apiKey/],
    [[{ name: 'home' }, { name: 'home' }], /listed twice/],
  ])('rejects %j', (consoles, message) => {
    expect(() => read(...consoles)).toThrow(message);
  });
});
