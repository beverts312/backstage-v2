import { createBackendPlugin } from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import {
  ringServiceRef,
  RingService,
} from '@beverts312/backstage-plugin-ring-node';
import { FAKE_RING } from '@beverts312/backstage-plugin-ring-node/testUtils';
import { readFileSync } from 'fs';
import { AddressInfo, connect, createServer } from 'net';
import { resolve } from 'path';
import request from 'supertest';
import { parse } from 'yaml';
import { ringFixturesPlugin } from './ringFixtures';

// The dev app config, on this test's port, is all that connects these.
it('has a linked Ring account, where things can happen', async () => {
  // The config needs a port before the backend has one, so this passes it on.
  let backendPort = 0;
  const forwarder = createServer(socket => {
    const target = connect(backendPort, 'localhost');
    socket.on('error', () => target.destroy());
    target.on('error', () => socket.destroy());
    socket.pipe(target).pipe(socket);
  });
  await new Promise<void>(done => forwarder.listen(0, 'localhost', done));
  const { port } = forwarder.address() as AddressInfo;
  const data = parse(
    readFileSync(
      resolve(__dirname, '../../app-config.yaml'),
      'utf8',
    ).replaceAll('localhost:7007', `localhost:${port}`),
  );
  let ring!: RingService;
  const backend = await startTestBackend({
    features: [
      mockServices.rootConfig.factory({
        data: {
          ring: data.ring,
          backend: { baseUrl: `http://localhost:${port}` },
        },
      }),
      ringFixturesPlugin,
      createBackendPlugin({
        pluginId: 'test',
        register(env) {
          env.registerInit({
            deps: { ref: ringServiceRef },
            async init({ ref }) {
              ring = ref;
            },
          });
        },
      }),
    ],
  });
  backendPort = backend.server.port();
  try {
    expect((await ring.listDevices()).map(({ name }) => name)).toEqual([
      'Front door',
      'Garden',
      'Driveway',
      'Shed',
    ]);
    const { doorbell } = FAKE_RING;
    const before = (await ring.listEvents(doorbell)).events[0];
    const trigger = (body: object, id: string = doorbell) =>
      request(backend.server).post(`/fixtures/ring/trigger/${id}`).send(body);
    expect((await trigger({ type: 'ding', seconds: 0.01 })).status).toBe(204);
    await new Promise(done => setTimeout(done, 20));
    const [event] = (await ring.listEvents(doorbell)).events;
    expect(event.kind).toBe('ding');
    expect(event.id).not.toBe(before.id);
    expect((await trigger({ type: 'fire' })).status).toBe(400);
    expect((await trigger({ type: 'ding' }, 'nope')).status).toBe(400);
  } finally {
    await backend.stop();
    forwarder.close();
  }
});
