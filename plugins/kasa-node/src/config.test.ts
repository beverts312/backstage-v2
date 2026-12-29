import { ConfigReader } from '@backstage/config';
import { normalizeMacAddress, readKasaConfig } from './config';

const read = (kasa: object) =>
  readKasaConfig(new ConfigReader({ kasa } as any));

describe('readKasaConfig', () => {
  it('needs no config', () => {
    expect(readKasaConfig(new ConfigReader({}))).toEqual({
      addresses: [],
      protections: [],
      pollIntervalMs: 10_000,
    });
  });

  it('reads everything', () => {
    expect(
      read({
        hosts: ['192.0.2.31', 'Plug.example.com:1234'],
        protected: ['00-00-5E-00-53-31', '00005e005332/3'],
        pollInterval: { seconds: 30 },
      }),
    ).toEqual({
      addresses: [
        { host: '192.0.2.31', port: 9999 },
        { host: 'plug.example.com', port: 1234 },
      ],
      protections: [
        { macAddress: '00:00:5e:00:53:31' },
        { macAddress: '00:00:5e:00:53:32', outlet: 3 },
      ],
      pollIntervalMs: 30_000,
    });
  });

  it.each([
    [{ hosts: ['http://192.0.2.31'] }, /kasa.hosts\[0\]: .*not an IP address/],
    [{ hosts: ['192.0.2.31:99999'] }, /not an IP address/],
    [{ hosts: ['192.0.2.31', '192.0.2.31:9999'] }, /listed twice/],
    [{ protected: ['192.0.2.31'] }, /kasa.protected\[0\]: .*MAC address/],
    [{ protected: ['00:00:5e:00:53'] }, /MAC address/],
    [{ protected: ['00:00:5e:00:53:31/0'] }, /MAC address/],
    [{ protected: ['00:00:5e:00:53:31/'] }, /MAC address/],
    [{ protected: ['00:00:5e:00:53:31/1/2'] }, /MAC address/],
    [{ pollInterval: { seconds: 1 } }, /from 2 seconds/],
    [{ pollInterval: { hours: 2 } }, /from 2 seconds/],
  ])('rejects %j', (config, message) => {
    expect(() => read(config)).toThrow(message);
  });
});

describe('normalizeMacAddress', () => {
  it('refuses mixed separators', () => {
    expect(normalizeMacAddress('00:00-5e:00:53:31')).toBeUndefined();
  });
});
