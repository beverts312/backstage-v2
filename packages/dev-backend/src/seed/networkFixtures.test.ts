import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { Config, ConfigReader } from '@backstage/config';
import { ScmIntegrations } from '@backstage/integration';
import { parseEntityYaml } from '@backstage/plugin-catalog-node';
import { UrlReaders } from '@backstage/backend-defaults/urlReader';
import {
  createGithubClient,
  publishPullRequest,
  readGithubRepoFiles,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import { FAKE_HUE } from '@beverts312/backstage-plugin-hue-node/testUtils';
import { createProtectService } from '@beverts312/backstage-plugin-protect-node';
import { FAKE_PROTECT } from '@beverts312/backstage-plugin-protect-node/testUtils';
import { createUbiquitiService } from '@beverts312/backstage-plugin-ubiquiti-node';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { parse } from 'yaml';
import { githubFixturesPlugin } from './githubFixtures';
import { unifiFixturesPlugin } from './unifiFixtures';

const FILE_URL =
  'https://github.example/example/catalog/blob/main/entities/home.yaml';

// The dev app config, on this test's port, is all that connects these to the
// fakes. That is what this tests.
describe('fake UniFi console and GitHub', () => {
  let config: Config;
  let backendUrl: string;

  beforeAll(async () => {
    const { server } = await startTestBackend({
      features: [
        unifiFixturesPlugin,
        githubFixturesPlugin,
        mockServices.rootConfig.factory({
          data: { backend: { baseUrl: 'http://localhost:7007' } },
        }),
      ],
    });
    backendUrl = `http://localhost:${server.port()}`;
    const text = readFileSync(
      resolve(__dirname, '../../app-config.yaml'),
      'utf8',
    ).replaceAll('localhost:7007', `localhost:${server.port()}`);
    config = new ConfigReader(parse(text));
  });

  it('has a site with devices and clients', async () => {
    const ubiquiti = createUbiquitiService({
      config,
      logger: mockServices.logger.mock(),
    });
    const [{ name }] = ubiquiti.listConsoles();
    const [home] = await ubiquiti.listSites(name);
    expect(await ubiquiti.listDevices(home)).toHaveLength(4);
    const clients = await ubiquiti.listClients(home);
    expect(clients).toHaveLength(6);

    // One is the bridge that catalog-backend-module-hue adds to the catalog. A bridge's ID
    // is its MAC address with `fffe` in the middle.
    const bridgeMac = FAKE_HUE.bridgeId
      .replace('fffe', '')
      .replace(/..(?!$)/g, '$&:');
    expect(clients.map(({ macAddress }) => macAddress)).toContain(bridgeMac);
    ubiquiti.stop();
  });

  it('has Protect devices, which can be changed', async () => {
    const protect = createProtectService({
      config,
      logger: mockServices.logger.mock(),
    });
    expect(await protect.listDevices('home')).toHaveLength(8);
    const patch = async (name: string, body: object) =>
      (
        await fetch(`${backendUrl}/fixtures/protect/${name}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        })
      ).status;
    // Told over the WebSocket, through the backend's own router.
    const opened = new Promise<void>(done => {
      protect.subscribe(event => {
        if (
          event.type === 'state' &&
          event.deviceIds.includes(FAKE_PROTECT.doorSensor)
        ) {
          done();
        }
      });
    });
    expect(await patch('doorSensor', { open: true })).toBe(204);
    await opened;
    const door = (await protect.listDevices('home')).find(
      ({ deviceId }) => deviceId === FAKE_PROTECT.doorSensor,
    );
    expect(door?.state.contact?.open).toBe(true);
    expect(await patch('camera', { open: true })).toBe(400);
    expect(await patch('camera', { motion: 1 })).toBe(400);
    expect(await patch('camera', {})).toBe(400);
    expect(await patch('apiKey', { open: true })).toBe(404);
    protect.stop();
  });

  it('has a catalog repo that the catalog can read', async () => {
    const targets = config
      .getConfigArray('catalog.locations')
      .map(location => location.getString('target'));
    expect(targets).toContain(FILE_URL);

    const reader = UrlReaders.default({
      config,
      logger: mockServices.logger.mock(),
    });
    const file = await (await reader.readUrl(FILE_URL)).buffer();
    const results = [
      ...parseEntityYaml(file, { type: 'url', target: FILE_URL }),
    ];
    expect(
      results.map(r => r.type === 'entity' && r.entity.metadata.name),
    ).toEqual(['media-player', 'doorbell']);
  });

  it('takes pull requests', async () => {
    const repo = {
      owner: 'example',
      name: 'catalog',
      branch: 'main',
      path: '',
    };
    const client = await createGithubClient({
      integrations: ScmIntegrations.fromConfig(config),
      repoUrl: 'https://github.example/example/catalog',
    });
    const { sha } = await readGithubRepoFiles({ client, repo });
    const reader = UrlReaders.default({
      config,
      logger: mockServices.logger.mock(),
    });
    // The folder of imported clients, which starts empty.
    const { target } = config
      .getConfigArray('catalog.locations')
      .map(location => ({ target: location.getString('target') }))
      .find(location => location.target.includes('*'))!;
    expect((await reader.search(target)).files).toEqual([]);

    const { url } = await publishPullRequest({
      client,
      repo,
      branch: 'test',
      changes: [{ path: 'ubiquiti/home/new.yaml', content: 'new: 1\n' }],
      baseSha: sha,
      title: 'Add a file',
      body: '',
    });
    expect(new URL(url).pathname).toBe(
      '/fixtures/github/example/catalog/pull/100',
    );

    await client.request(
      'PUT /repos/{owner}/{repo}/pulls/{pull_number}/merge',
      {
        owner: repo.owner,
        repo: repo.name,
        pull_number: 100,
      },
    );
    const { files } = await reader.search(target);
    expect(files.map(file => file.url)).toEqual([
      'https://github.example/example/catalog/blob/main/ubiquiti/home/new.yaml',
    ]);
    expect((await files[0].content()).toString()).toBe('new: 1\n');
  });
});
