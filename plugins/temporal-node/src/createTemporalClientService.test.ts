import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { Connection } from '@temporalio/client';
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
  });
});
