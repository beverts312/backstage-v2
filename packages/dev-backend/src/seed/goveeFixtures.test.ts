import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { createGoveeService } from '@beverts312/backstage-plugin-govee-node';
import { FAKE_GOVEE } from '@beverts312/backstage-plugin-govee-node/testUtils';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { parse } from 'yaml';
import { goveeFixturesPlugin } from './goveeFixtures';

// The dev app config, on this test's port, is all that connects these.
it('has a Govee account with lights that work', async () => {
  const { server } = await startTestBackend({
    features: [goveeFixturesPlugin],
  });
  const text = readFileSync(
    resolve(__dirname, '../../app-config.yaml'),
    'utf8',
  ).replaceAll('localhost:7007', `localhost:${server.port()}`);
  const govee = createGoveeService({
    config: new ConfigReader(parse(text)),
    logger: mockServices.logger.mock(),
  });
  expect((await govee.listLights()).map(({ name }) => name)).toEqual([
    'TV backlight',
    'Reading lamp',
    'Hallway',
    'Garden lights',
  ]);
  const { colorLight } = FAKE_GOVEE;
  await govee.setState(colorLight, { color: '#0000ff', brightness: 10 });
  expect(await govee.getState(colorLight)).toEqual({
    on: true,
    brightness: 10,
    color: '#0000ff',
    reachable: true,
  });
  govee.stop();
});
