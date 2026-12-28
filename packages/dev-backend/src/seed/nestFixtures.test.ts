import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { createNestService } from '@beverts312/backstage-plugin-nest-node';
import { FAKE_NEST } from '@beverts312/backstage-plugin-nest-node/testUtils';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { parse } from 'yaml';
import { nestFixturesPlugin } from './nestFixtures';

// The dev app config, on this test's port, is all that connects these.
it('has a Nest account with thermostats that work', async () => {
  const { server } = await startTestBackend({
    features: [nestFixturesPlugin],
  });
  const text = readFileSync(
    resolve(__dirname, '../../app-config.yaml'),
    'utf8',
  ).replaceAll('localhost:7007', `localhost:${server.port()}`);
  const nest = createNestService({
    config: new ConfigReader(parse(text)),
    logger: mockServices.logger.mock(),
  });
  try {
    expect((await nest.listDevices()).map(({ name }) => name)).toEqual([
      'Living room',
      'Upstairs',
      'Garage',
    ]);
    const { heatOnly } = FAKE_NEST;
    await nest.setState(heatOnly, { heatCelsius: 22 });
    // Only an event can tell that it started to heat.
    const heating = new Promise(done => {
      nest.subscribe(async () => done(await nest.getState(heatOnly)));
    });
    expect(await heating).toMatchObject({ heatCelsius: 22, hvac: 'heating' });
  } finally {
    nest.stop();
  }
});
