import { ConfigReader } from '@backstage/config';
import { ScmIntegrations } from '@backstage/integration';
import { FakeGithub } from '@beverts312/backstage-plugin-catalog-repo-node/testUtils';
import { readUbiquitiAssociations } from './associations';
import { readUbiquitiCatalogRepo } from './catalogRepo';

const HOME = { console: 'home', site: 'default' };
const PATH = 'ubiquiti-associations/home-default.yaml';
const SITE = 'site: resource:default/ubiquiti-site-home-default\n';

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0)) await fn();
});

async function read(files: Record<string, string>, token = 'fake-token') {
  const server = await new FakeGithub(files).listen();
  cleanup.push(() => server.close());
  const config = new ConfigReader({
    integrations: {
      github: [{ host: 'github.example', apiBaseUrl: server.url, token }],
    },
    ubiquiti: { catalogRepo: { url: 'https://github.example/me/catalog' } },
  });
  return readUbiquitiAssociations({
    integrations: ScmIntegrations.fromConfig(config),
    repo: readUbiquitiCatalogRepo(config)!,
  });
}

describe('readUbiquitiAssociations', () => {
  it("reads a site's file, with full refs and normal MAC addresses", async () => {
    const associations = await read({
      [PATH]: `${SITE}entities:
  - ref: resource:default/hue-bridge-home
    clientMac: '00-00-5E-00-53-02'
  - ref: Component:NAS
`,
    });
    expect(associations.forSite(HOME)).toEqual([
      {
        ref: 'resource:default/hue-bridge-home',
        clientMac: '00:00:5e:00:53:02',
      },
      { ref: 'component:default/nas' },
    ]);
  });

  it('gives an empty list for a site without a file', async () => {
    expect((await read({ 'a.yaml': 'a: 1' })).forSite(HOME)).toEqual([]);
  });

  it('throws if the repo can not be read', async () => {
    await expect(read({}, 'wrong')).rejects.toThrow(/Bad credentials/);
  });

  it.each([
    ['is empty', '', /site: must be an entity ref/],
    ['is not YAML', 'a: [', /not valid/],
    [
      'is for another site',
      'site: resource:default/other\nentities: []',
      /site: must be resource:default\/ubiquiti-site-home-default/,
    ],
    ['has no list', SITE, /entities: must be a list/],
    ['has an entry without a ref', `${SITE}entities: [{}]`, /entities\.0\.ref/],
    ['has an empty entry', `${SITE}entities: [null]`, /entities\.0\.ref/],
    ['has a ref without a kind', `${SITE}entities: [{ref: tv}]`, /its kind/],
    [
      'lists the site itself',
      `${SITE}entities: [{ref: 'resource:ubiquiti-site-home-default'}]`,
      /the site itself/,
    ],
    [
      'has a bad MAC address',
      `${SITE}entities: [{ref: 'resource:tv', clientMac: 12}]`,
      /entities\.0\.clientMac/,
    ],
    [
      'lists an entity twice',
      `${SITE}entities: [{ref: 'resource:tv'}, {ref: 'resource:default/tv'}]`,
      /listed twice/,
    ],
  ])('refuses a file that %s', async (_, content, error) => {
    const associations = await read({ [PATH]: content });
    expect(() => associations.forSite(HOME)).toThrow(error);
    // Other sites are not affected.
    expect(associations.forSite({ ...HOME, site: 'x' })).toEqual([]);
  });
});

describe('readUbiquitiCatalogRepo', () => {
  const readConfig = (catalogRepo?: object) =>
    readUbiquitiCatalogRepo(
      new ConfigReader({ ubiquiti: { catalogRepo } as any }),
    );

  it('has defaults', () => {
    expect(readConfig()).toBeUndefined();
    expect(readConfig({ url: 'https://github.com/me/catalog.git' })).toEqual({
      url: 'https://github.com/me/catalog',
      owner: 'me',
      name: 'catalog',
      branch: 'main',
      path: 'ubiquiti',
      associationsPath: 'ubiquiti-associations',
    });
  });

  it.each([
    [{ url: 'https://github.com/me' }, /url/],
    [{ url: 'https://github.com/me/catalog/tree/main' }, /url/],
    [{ url: 'https://github.com/a/b', associationsPath: '/' }, /Path/],
    [{ url: 'https://github.com/a/b', associationsPath: 'a/../b' }, /Path/],
    [{ url: 'https://github.com/a/b', path: '..' }, /catalogRepo\.path/],
    [
      { url: 'https://github.com/a/b', path: 'ubiquiti-associations/x' },
      /each/,
    ],
    [{ url: 'https://github.com/a/b', associationsPath: 'ubiquiti/x' }, /each/],
  ])('refuses %j', (config, error) => {
    expect(() => readConfig(config)).toThrow(error);
  });
});
