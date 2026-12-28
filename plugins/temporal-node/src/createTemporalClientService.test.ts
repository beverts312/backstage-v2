import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { Connection } from '@temporalio/client';
import Long from 'long';
import { createTemporalClientService } from './createTemporalClientService';

const local = {
  name: 'local',
  address: 'localhost:7233',
  namespaces: ['one', 'two'],
  uiBaseUrl: 'http://localhost:8233/',
};

/** Not connected, but real enough to make a client. */
function fakeConnection() {
  const connection = Connection.lazy();
  const close = jest.spyOn(connection, 'close');
  return { connection, close };
}

function setup(...connections: object[]) {
  const lifecycle = mockServices.rootLifecycle.mock();
  const service = createTemporalClientService({
    config: new ConfigReader({ temporal: { connections } }),
    logger: mockServices.logger.mock(),
    lifecycle,
  });
  const shutdown = async () => lifecycle.addShutdownHook.mock.calls[0][0]();
  return { service, shutdown };
}

describe('createTemporalClientService', () => {
  let connect: jest.SpiedFunction<typeof Connection.connect>;

  beforeEach(() => {
    connect = jest.spyOn(Connection, 'connect');
  });
  afterEach(() => jest.restoreAllMocks());

  it('connects on first use and shares the connection', async () => {
    const { connection } = fakeConnection();
    connect.mockResolvedValue(connection);
    const { service } = setup(local);
    expect(connect).not.toHaveBeenCalled();

    const [one, two] = await Promise.all([
      service.getClient('one'),
      service.getClient('two'),
    ]);
    expect(one.options.namespace).toBe('one');
    expect(two.options.namespace).toBe('two');
    expect(one.connection).toBe(connection);
    expect(two.connection).toBe(connection);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledWith({ address: 'localhost:7233' });
  });

  it('connects to each cluster', async () => {
    connect.mockImplementation(async () => fakeConnection().connection);
    const { service } = setup(local, {
      name: 'other',
      address: 'other:7233',
      namespaces: ['three'],
    });
    await service.getClient('one');
    await service.getClient('three');
    expect(connect.mock.calls.map(([o]) => o?.address)).toEqual([
      'localhost:7233',
      'other:7233',
    ]);
  });

  it('passes on TLS settings', async () => {
    connect.mockResolvedValue(fakeConnection().connection);
    const { service } = setup({
      ...local,
      tls: { ca: 'CA', cert: 'CERT', key: 'KEY', serverName: 'name' },
    });
    await service.getClient('one');
    expect(connect).toHaveBeenCalledWith({
      address: 'localhost:7233',
      tls: {
        serverRootCACertificate: Buffer.from('CA'),
        clientCertPair: { crt: Buffer.from('CERT'), key: Buffer.from('KEY') },
        serverNameOverride: 'name',
      },
    });
  });

  it('uses TLS for an empty tls setting', async () => {
    connect.mockResolvedValue(fakeConnection().connection);
    const { service } = setup({ ...local, tls: {} });
    await service.getClient('one');
    expect(connect).toHaveBeenCalledWith({
      address: 'localhost:7233',
      tls: {},
    });
  });

  it('tries again after a failed connection', async () => {
    const { connection } = fakeConnection();
    connect
      .mockRejectedValueOnce(new Error('refused'))
      .mockResolvedValueOnce(connection);
    const { service } = setup(local);
    await expect(service.getClient('one')).rejects.toThrow(
      "Could not connect to Temporal 'local' at localhost:7233: refused",
    );
    await expect(service.getClient('one')).resolves.toMatchObject({
      connection,
    });
  });

  it('reports a config mistake on use, not on creation', async () => {
    const { service } = setup(local, local);
    await expect(service.getClient('one')).rejects.toThrow(/listed twice/);
    expect(connect).not.toHaveBeenCalled();
  });

  it('closes connections at shutdown, also one that is still opening', async () => {
    const { connection, close } = fakeConnection();
    let opened: (c: Connection) => void;
    connect.mockReturnValue(
      new Promise(resolve => {
        opened = resolve;
      }),
    );
    const { service, shutdown } = setup(local);
    const client = service.getClient('one');
    const stopping = shutdown();
    opened!(connection);
    await Promise.all([client, stopping]);
    expect(close).toHaveBeenCalledTimes(1);
    await expect(service.getClient('one')).rejects.toThrow(/shutting down/);
  });

  it('links to the Temporal UI', () => {
    const { service } = setup(local, {
      name: 'no-ui',
      address: 'other:7233',
      namespaces: ['three'],
    });
    expect(service.getUiUrl('one', 'a/b c', 'run')).toBe(
      'http://localhost:8233/namespaces/one/workflows/a%2Fb%20c/run/history',
    );
    expect(service.getUiUrl('one', 'id')).toBe(
      'http://localhost:8233/namespaces/one/workflows/id',
    );
    expect(service.getUiUrl('three', 'id')).toBeUndefined();
    expect(service.getScheduleUiUrl('one', 'a/b')).toBe(
      'http://localhost:8233/namespaces/one/schedules/a%2Fb',
    );
    expect(service.getScheduleUiUrl('three', 'id')).toBeUndefined();
  });

  describe('namespaces', () => {
    const details = (name: string, info: object = {}) => ({
      namespaceInfo: { name, state: 1, ...info },
      config: {
        workflowExecutionRetentionTtl: { seconds: Long.fromNumber(86400) },
      },
    });
    const grpcError = (code: number) =>
      Object.assign(new Error('at 10.0.0.1'), {
        code,
        details: '',
        metadata: {},
      });
    /** A connection to a cluster that answers with these. */
    function cluster(api: { describe?: jest.Mock; list?: jest.Mock }) {
      const { connection } = fakeConnection();
      Object.assign(connection.workflowService, {
        ...(api.describe ? { describeNamespace: api.describe } : {}),
        ...(api.list ? { listNamespaces: api.list } : {}),
      });
      return connection;
    }

    it('describes the namespaces that a connection lists', async () => {
      connect.mockResolvedValue(
        cluster({
          describe: jest.fn(async ({ namespace }) => {
            if (namespace === 'two') {
              throw grpcError(5);
            }
            return details(namespace, { state: 2, description: 'First' });
          }),
        }),
      );
      const { service } = setup(local);
      const one = {
        name: 'one',
        connection: 'local',
        state: 'deprecated',
        description: 'First',
        retentionSeconds: 86400,
        uiUrl: 'http://localhost:8233/namespaces/one/workflows',
      };
      expect(await service.listNamespaces()).toEqual({
        connections: [{ name: 'local' }],
        namespaces: [
          one,
          {
            name: 'two',
            connection: 'local',
            uiUrl: 'http://localhost:8233/namespaces/two/workflows',
            error: 'not-found',
          },
        ],
      });
      expect(await service.getNamespace('one')).toEqual(one);
      await expect(service.getNamespace('three')).rejects.toThrow(
        /'three' is not configured/,
      );
    });

    it("asks the default connection's cluster, in pages", async () => {
      const token = new Uint8Array([1]);
      const list = jest
        .fn()
        .mockResolvedValueOnce({
          namespaces: [details('temporal-system'), details('open')],
          nextPageToken: token,
        })
        .mockResolvedValueOnce({
          // The other connection has 'one', so that is not this cluster's.
          namespaces: [details('one'), details('last')],
          nextPageToken: new Uint8Array(),
        });
      connect.mockImplementation(async options =>
        options?.address === 'main:7233'
          ? cluster({ list })
          : cluster({
              describe: jest.fn(async ({ namespace }) => details(namespace)),
            }),
      );
      const lifecycle = mockServices.rootLifecycle.mock();
      const service = createTemporalClientService({
        config: new ConfigReader({
          temporal: {
            defaultConnection: 'main',
            connections: [
              { name: 'main', address: 'main:7233' },
              { ...local, namespaces: ['one'] },
            ],
          },
        }),
        logger: mockServices.logger.mock(),
        lifecycle,
      });
      const { connections, namespaces } = await service.listNamespaces();
      expect(connections).toEqual([{ name: 'main' }, { name: 'local' }]);
      expect(namespaces.map(n => [n.connection, n.name, n.state])).toEqual([
        ['main', 'open', 'registered'],
        ['main', 'last', 'registered'],
        ['local', 'one', 'registered'],
      ]);
      expect(list.mock.calls[1][0].nextPageToken).toBe(token);
    });

    it('does not wait long for a cluster, but uses it once it connects', async () => {
      jest.useFakeTimers();
      try {
        let opened: (c: Connection) => void;
        connect.mockReturnValue(
          new Promise(resolve => {
            opened = resolve;
          }),
        );
        const { service } = setup(local);
        const slow = service.getNamespace('one');
        await jest.advanceTimersByTimeAsync(3_000);
        expect((await slow).error).toBe('unavailable');

        opened!(cluster({ describe: jest.fn(async () => details('one')) }));
        expect((await service.getNamespace('one')).state).toBe('registered');
        expect(connect).toHaveBeenCalledTimes(1);
      } finally {
        jest.useRealTimers();
      }
    });

    it('shows a cluster that is down, and still shows the others', async () => {
      connect.mockImplementation(async options => {
        if (options?.address === 'up:7233') {
          return cluster({
            describe: jest.fn(async ({ namespace }) => details(namespace)),
          });
        }
        throw new Error('refused');
      });
      const { service } = setup(local, {
        name: 'up',
        address: 'up:7233',
        namespaces: ['three'],
      });
      const { connections, namespaces } = await service.listNamespaces();
      expect(connections).toEqual([
        { name: 'local', error: 'unavailable' },
        { name: 'up' },
      ]);
      expect(namespaces.map(n => [n.name, n.error])).toEqual([
        ['one', 'unavailable'],
        ['two', 'unavailable'],
        ['three', undefined],
      ]);

      const open = setup({ name: 'open', address: 'open:7233' });
      expect(await open.service.listNamespaces()).toEqual({
        connections: [{ name: 'open', error: 'unavailable' }],
        namespaces: [],
      });
    });
  });
});
