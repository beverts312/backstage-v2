import { ConfigReader } from '@backstage/config';
import { findConnection, readTemporalConfig } from './config';

const read = (temporal?: object) =>
  readTemporalConfig(new ConfigReader(temporal ? { temporal } : {}));

const a = { name: 'a', address: 'a:7233', namespaces: ['one', 'two'] };
const b = { name: 'b', address: 'b:7233' };

describe('readTemporalConfig', () => {
  it('has no connections by default', () => {
    expect(read()).toEqual({ connections: [] });
  });

  it('reads connections', () => {
    expect(
      read({
        defaultConnection: 'b',
        connections: [
          {
            ...a,
            uiBaseUrl: 'https://temporal.example.com/ui/',
            tls: { ca: 'CA', cert: 'CERT', key: 'KEY', serverName: 'name' },
          },
          { ...b, tls: {} },
        ],
      }),
    ).toEqual({
      defaultConnection: 'b',
      connections: [
        {
          ...a,
          uiBaseUrl: 'https://temporal.example.com/ui',
          tls: {
            ca: 'CA',
            clientCert: { cert: 'CERT', key: 'KEY' },
            serverName: 'name',
          },
        },
        { ...b, tls: {} },
      ],
    });
  });

  it('makes a single connection the default', () => {
    expect(read({ connections: [b] }).defaultConnection).toBe('b');
  });

  it.each([
    [{ connections: [a, { ...b, name: 'a' }] }, /'a' is listed twice/],
    [
      { connections: [a, { ...b, namespaces: ['two'] }] },
      /'two' is on both 'a' and 'b'/,
    ],
    [{ connections: [a], defaultConnection: 'x' }, /no connection named 'x'/],
    [{ connections: [a, b] }, /'b' needs 'namespaces'/],
    [{ connections: [{ ...a, namespaces: [] }] }, /at least one namespace/],
    [{ connections: [{ ...a, tls: { cert: 'x' } }] }, /'cert' and 'key'/],
    [{ connections: [{ ...a, tls: { key: 'x' } }] }, /'cert' and 'key'/],
    [{ connections: [{ ...a, uiBaseUrl: 'ftp://x' }] }, /uiBaseUrl/],
    [{ connections: [{ ...a, uiBaseUrl: 'nope' }] }, /uiBaseUrl/],
    [{ connections: [{ name: 'a' }] }, /address/],
  ])('refuses %j', (config, message) => {
    expect(() => read(config)).toThrow(message);
  });
});

describe('findConnection', () => {
  it('prefers the connection that lists the namespace', () => {
    const config = read({ connections: [b, a], defaultConnection: 'b' });
    expect(findConnection(config, 'two').name).toBe('a');
    expect(findConnection(config, 'other').name).toBe('b');
  });

  it("only gives Temporal's own namespace to a connection that lists it", () => {
    const own = 'temporal-system';
    expect(() => findConnection(read({ connections: [b] }), own)).toThrow(
      /not configured/,
    );
    const listed = read({ connections: [{ ...b, namespaces: [own] }] });
    expect(findConnection(listed, own).name).toBe('b');
  });

  it('refuses other namespaces when the default lists its own', () => {
    const config = read({ connections: [a] });
    expect(() => findConnection(config, 'other')).toThrow(
      /'other' is not configured.*temporal.connections/,
    );
  });
});
