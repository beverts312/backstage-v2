import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import {
  Entity,
  entityEnvelopeSchemaValidator,
  resourceEntityV1alpha1Validator,
} from '@backstage/catalog-model';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { FakeGithub } from '@beverts312/backstage-plugin-catalog-repo-node/testUtils';
import {
  createUbiquitiService,
  readUbiquitiAssociations,
  readUbiquitiCatalogRepo,
} from '@beverts312/backstage-plugin-ubiquiti-node';
import {
  FAKE_UNIFI,
  FakeUnifiConsole,
} from '@beverts312/backstage-plugin-ubiquiti-node/testUtils';
import { UbiquitiEntityProvider } from './UbiquitiEntityProvider';

const SITE = 'resource:default/ubiquiti-site-home-default';
const SWITCH = 'ubiquiti-switch-00005e005302';
const FILE = 'ubiquiti-associations/home-default.yaml';
const HUE = 'resource:default/hue-bridge-home';
const NAS = 'component:default/nas';
const listing = (...refs: string[]) =>
  JSON.stringify({ site: SITE, entities: refs.map(ref => ({ ref })) });

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0)) await fn();
});

async function setup(options: { file?: string; inCatalog?: Entity[] } = {}) {
  const fake = new FakeUnifiConsole();
  const unifi = await fake.listen();
  const github = new FakeGithub(options.file ? { [FILE]: options.file } : {});
  const githubServer = await github.listen();
  const config = new ConfigReader({
    integrations: {
      github: [
        {
          host: 'github.example',
          apiBaseUrl: githubServer.url,
          token: 'fake-token',
        },
      ],
    },
    ubiquiti: {
      consoles: [{ name: 'home', host: unifi.url, apiKey: FAKE_UNIFI.apiKey }],
      catalogRepo: { url: 'https://github.example/me/catalog' },
    },
  });
  const ubiquiti = createUbiquitiService({
    config,
    logger: mockServices.logger.mock(),
    cacheMs: 0,
  });
  const logger = mockServices.logger.mock();
  logger.child.mockReturnValue(logger);
  const catalog = catalogServiceMock.mock({
    getEntityByRef: async ref =>
      ref === SITE ? options.inCatalog?.[0] : undefined,
  });
  const provider = new UbiquitiEntityProvider({
    console: 'home',
    ubiquiti,
    readAssociations: () =>
      readUbiquitiAssociations({
        integrations: ScmIntegrations.fromConfig(config),
        repo: readUbiquitiCatalogRepo(config)!,
      }),
    auth: mockServices.auth(),
    catalog,
    logger,
    owner: 'group:default/home',
    taskRunner: { run: async () => {} },
    associationsTaskRunner: { run: async () => {} },
  });
  const applyMutation = jest.fn(async (_mutation: any) => {});
  await provider.connect({ applyMutation, refresh: async () => {} });
  let githubOpen = true;
  const closeGithub = async () => {
    if (githubOpen) await githubServer.close();
    githubOpen = false;
  };
  cleanup.push(
    () => ubiquiti.stop(),
    () => unifi.close(),
    closeGithub,
  );
  const entities = (): Entity[] =>
    (applyMutation.mock.lastCall?.[0].entities ?? []).map(
      (item: any) => item.entity,
    );
  return {
    fake,
    unifi,
    ubiquiti,
    provider,
    applyMutation,
    logger,
    catalog,
    closeGithub,
    entities,
    named: (name: string) => entities().find(e => e.metadata.name === name),
    associated: () =>
      entities().find(e => e.metadata.name === 'ubiquiti-site-home-default')
        ?.spec?.dependencyOf,
    /** Puts a file on the base branch, or removes it. */
    push: (content?: string) => {
      const files = new Map(Object.entries(github.filesOn('main')));
      files.delete(FILE);
      if (content !== undefined) files.set(FILE, content);
      const main = github.refs.get('heads/main')!;
      const commit = github.putCommit(github.putTree(files), [main], 'change');
      github.refs.set('heads/main', commit);
    },
  };
}

describe('UbiquitiEntityProvider', () => {
  it('provides valid entities for every site and device', async () => {
    const { provider, applyMutation, entities, named } = await setup();
    await provider.sync();

    const [mutation] = applyMutation.mock.lastCall!;
    expect(mutation.type).toBe('full');
    expect(mutation.entities[0].locationKey).toBe('ubiquiti:home');
    const validate = entityEnvelopeSchemaValidator();
    for (const entity of entities()) {
      expect(() => validate(entity)).not.toThrow();
      await expect(resourceEntityV1alpha1Validator.check(entity)).resolves.toBe(
        true,
      );
    }
    expect(
      entities().map(({ metadata, spec }) => [metadata.name, spec?.type]),
    ).toEqual([
      ['ubiquiti-site-home-default', 'ubiquiti-site'],
      ['ubiquiti-router-00005e005301', 'ubiquiti-router'],
      [SWITCH, 'ubiquiti-switch'],
      ['ubiquiti-access-point-00005e005303', 'ubiquiti-access-point'],
      ['ubiquiti-access-point-00005e005304', 'ubiquiti-access-point'],
      ['ubiquiti-site-home-cabin01', 'ubiquiti-site'],
      ['ubiquiti-router-00005e005305', 'ubiquiti-router'],
    ]);
    expect(named(SWITCH)).toEqual({
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Resource',
      metadata: {
        name: SWITCH,
        title: 'Office switch',
        description: 'USW 24',
        annotations: {
          'backstage.io/managed-by-location': 'ubiquiti:home',
          'backstage.io/managed-by-origin-location': 'ubiquiti:home',
          'ubiquiti.beverts312.io/console': 'home',
          'ubiquiti.beverts312.io/site-reference': 'default',
          'ubiquiti.beverts312.io/device-mac': '00:00:5e:00:53:02',
        },
      },
      spec: {
        type: 'ubiquiti-switch',
        owner: 'group:default/home',
        dependsOn: [SITE],
      },
    });
  });

  it('keeps the refs of what is renamed, and removes what is gone', async () => {
    const { fake, provider, entities, named } = await setup();
    await provider.sync();
    fake.renameSite(FAKE_UNIFI.home, 'House');
    fake.updateDevice(FAKE_UNIFI.switch, { name: 'Den switch' });
    fake.removeDevice(FAKE_UNIFI.gardenAccessPoint);
    await provider.sync();
    expect(named('ubiquiti-site-home-default')?.metadata.title).toBe('House');
    expect(named(SWITCH)?.metadata.title).toBe('Den switch');
    expect(entities()).toHaveLength(6);
  });

  it('gives the same entities when a device goes offline or a client connects', async () => {
    const { fake, provider, entities } = await setup();
    await provider.sync();
    const before = entities();
    fake.updateDevice(FAKE_UNIFI.switch, {
      state: 'OFFLINE',
      ipAddress: '192.0.2.99',
      firmwareVersion: '9.9',
    });
    fake.disconnectClient(FAKE_UNIFI.phone);
    await provider.sync();
    expect(entities()).toEqual(before);
  });

  it('keeps the entities if the console is offline or gives an incomplete list', async () => {
    const { unifi, ubiquiti, provider, applyMutation, logger } = await setup();
    await provider.sync();
    applyMutation.mockClear();

    jest.spyOn(ubiquiti, 'listSites').mockResolvedValueOnce([]);
    await provider.sync();
    jest
      .spyOn(ubiquiti, 'listDevices')
      .mockRejectedValueOnce(new Error('it gave an incomplete list'));
    await provider.sync();
    await unifi.close();
    await provider.sync();
    expect(applyMutation).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledTimes(3);
  });

  it('tries the console again when it was offline at startup', async () => {
    const { ubiquiti, provider, entities } = await setup();
    jest
      .spyOn(ubiquiti, 'listSites')
      .mockRejectedValueOnce(new Error('offline'));
    await provider.sync();
    expect(entities()).toEqual([]);
    await provider.syncAssociations();
    expect(entities()).toHaveLength(7);
  });

  describe('associations', () => {
    it('follows the file, without calling the console', async () => {
      const { fake, provider, applyMutation, associated, push } = await setup({
        file: listing(HUE),
      });
      await provider.sync();
      expect(associated()).toEqual([HUE]);
      applyMutation.mockClear();
      const { length } = fake.requests;

      await provider.syncAssociations();
      expect(applyMutation).not.toHaveBeenCalled();
      push(listing(HUE, NAS));
      await provider.syncAssociations();
      expect(associated()).toEqual([NAS, HUE]);
      push();
      await provider.syncAssociations();
      expect(associated()).toBeUndefined();
      expect(applyMutation).toHaveBeenCalledTimes(2);
      expect(fake.requests).toHaveLength(length);
    });

    it('keeps the last good ones if the file is not valid', async () => {
      const { provider, associated, push, logger } = await setup({
        file: listing(HUE),
      });
      await provider.sync();
      push('entities: oops');
      await provider.syncAssociations();
      await provider.sync();
      expect(associated()).toEqual([HUE]);
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringMatching(/home-default\.yaml is not valid/),
      );
    });

    it('keeps the last good ones if the repo can not be read', async () => {
      const { provider, associated, closeGithub, logger } = await setup({
        file: listing(HUE),
      });
      await provider.sync();
      await closeGithub();
      await provider.sync();
      expect(associated()).toEqual([HUE]);
      expect(logger.error).toHaveBeenCalledTimes(1);
    });

    it('gets the last good ones from the catalog after a restart', async () => {
      const { provider, entities, associated } = await setup({
        file: 'entities: oops',
        inCatalog: [
          {
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'Resource',
            metadata: { name: 'ubiquiti-site-home-default' },
            spec: { dependencyOf: [HUE] },
          },
        ],
      });
      await provider.sync();
      expect(associated()).toEqual([HUE]);
      expect(entities()).toHaveLength(7);
    });

    it('writes nothing if the last good ones are not known', async () => {
      const { provider, catalog, applyMutation } = await setup({
        file: 'entities: oops',
      });
      catalog.getEntityByRef.mockRejectedValueOnce(new Error('starting'));
      await expect(provider.sync()).rejects.toThrow('starting');
      expect(applyMutation).not.toHaveBeenCalled();
      await provider.syncAssociations();
      expect(applyMutation).toHaveBeenCalledTimes(1);
    });

    it('tries again after a failed write', async () => {
      const { provider, applyMutation, associated, push } = await setup();
      await provider.sync();
      push(listing(HUE));
      applyMutation.mockRejectedValueOnce(new Error('database'));
      await expect(provider.syncAssociations()).rejects.toThrow('database');
      await provider.syncAssociations();
      expect(applyMutation).toHaveBeenCalledTimes(3);
      expect(associated()).toEqual([HUE]);
    });
  });
});
