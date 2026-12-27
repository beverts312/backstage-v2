import { ConfigReader } from '@backstage/config';
import { readHueConfig } from './config';
import { issueCertificate } from './__testUtils__/certificates';

const { cert } = issueCertificate('ecb5fafffe000001');
const bridge = {
  name: 'home',
  host: '192.0.2.10',
  bridgeId: 'ECB5FAFFFE000001',
  certificate: cert,
  applicationKey: 'key',
};
const read = (...bridges: object[]) =>
  readHueConfig(new ConfigReader({ hue: { bridges } } as any));

describe('readHueConfig', () => {
  it('needs no config', () => {
    expect(readHueConfig(new ConfigReader({}))).toEqual([]);
    expect(readHueConfig(new ConfigReader({ hue: {} }))).toEqual([]);
  });

  it('reads a bridge', () => {
    expect(read(bridge)).toEqual([
      {
        name: 'home',
        url: 'https://192.0.2.10',
        bridgeId: 'ecb5fafffe000001',
        certificate: expect.stringContaining('BEGIN CERTIFICATE'),
        applicationKey: 'key',
      },
    ]);
  });

  it('allows http for this machine, without a certificate', () => {
    const local = { ...bridge, certificate: undefined };
    expect(
      read({ ...local, host: 'http://localhost:7007/fixtures/hue/' })[0].url,
    ).toBe('http://localhost:7007/fixtures/hue');
  });

  it.each([
    [{ name: 'My Home' }, /hue.bridges\[0\].name/],
    [{ bridgeId: '1234' }, /bridgeId/],
    [{ host: 'http://192.0.2.10' }, /only allowed for this machine/],
    [{ host: 'http://localhost.example.com' }, /only allowed for this machine/],
    [{ host: 'ftp://192.0.2.10' }, /must be only a host/],
    [{ host: 'user:pass@192.0.2.10' }, /must be only a host/],
    [{ host: 'not a host' }, /not a host/],
    [{ certificate: undefined }, /certificate is needed/],
    [{ certificate: 'nope' }, /not a PEM certificate/],
    [{ applicationKey: undefined }, /applicationKey/],
  ])('rejects %j', (change, message) => {
    expect(() => read({ ...bridge, ...change })).toThrow(message);
  });

  it('rejects two bridges with one name', () => {
    expect(() => read(bridge, bridge)).toThrow(/listed twice/);
  });
});
