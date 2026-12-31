import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CloudProvider } from '@beverts312/backstage-plugin-cloud-resources-import';
import { CliDeps, runCli } from './cli';

const CONFIG = `
name: test
repo: { owner: acme, name: catalog, path: cloud }
defaults: { owner: group:default/platform }
sources:
  - vendor: example
`;
const ORDERS = 'cloud/example/prod/bucket/prod-orders.yaml';

let dir: string;
let config: string;
let buckets: { name: string; versioning: boolean }[];
let failing: boolean;
let out: string[];
let err: string[];

const provider: CloudProvider = {
  vendor: 'example',
  mappings: [
    { vendor: 'example', type: 'bucket', managedFields: ['versioning'] },
  ],
  scopes: async () => [{ id: 'one' }, { id: 'two' }],
  async *discover(_source, scope) {
    if (scope.id === 'two') {
      if (failing) throw new Error('access denied');
      return;
    }
    for (const { name, versioning } of buckets) {
      yield {
        vendor: 'example',
        type: 'bucket',
        externalId: `id-${name}`,
        name,
        accountAlias: 'prod',
        spec: { versioning },
      };
    }
  },
};

const run = (args: string[], deps: CliDeps = {}) => {
  out = [];
  err = [];
  return runCli([...args, '--config', config], {
    env: {},
    stdout: text => out.push(text),
    stderr: text => err.push(text),
    loadPackage: () => ({ createExampleProvider: () => provider }),
    ...deps,
  });
};
const write = () => run(['sync', '--write', '--dir', dir]);
const plan = (...args: string[]) => run(['plan', '--dir', dir, ...args]);

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'cloud-import-'));
  config = join(dir, 'cloud-import.yaml');
  await writeFile(config, CONFIG);
  buckets = [
    { name: 'orders', versioning: true },
    { name: 'logs', versioning: false },
  ];
  failing = false;
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('with a local checkout', () => {
  it('plans without changing files, then writes, then has no changes', async () => {
    expect(await plan()).toBe(2);
    expect(out.join('\n')).toContain('2 to create');
    expect(await readdir(dir)).toEqual(['cloud-import.yaml']);

    expect(await write()).toBe(2);
    expect(await readFile(join(dir, ORDERS), 'utf8')).toContain(
      'versioning: true',
    );

    expect(await plan()).toBe(0);
    expect(await write()).toBe(0);
  });

  it('keeps what people wrote in an update', async () => {
    await write();
    const file = join(dir, ORDERS);
    const text = await readFile(file, 'utf8');
    await writeFile(
      file,
      text.replace('group:default/platform', 'group:default/shop # ours'),
    );
    buckets[0].versioning = false;

    expect(await write()).toBe(2);
    const updated = await readFile(file, 'utf8');
    expect(updated).toContain('versioning: false');
    expect(updated).toContain('group:default/shop # ours');
  });

  it('stops at a mass deletion unless it is allowed', async () => {
    await write();
    buckets.pop();

    expect(await write()).toBe(1);
    expect(err.join('\n')).toContain('--allow-mass-delete');
    expect(await plan('--allow-mass-delete')).toBe(2);
    expect(out.join('\n')).toContain('1 to delete');
  });

  it('deletes nothing when a scope fails', async () => {
    await write();
    buckets.pop();
    failing = true;

    expect(await plan()).toBe(0);
    expect(out.join('\n')).toContain('access denied');
  });

  it('prints only JSON on stdout with --json', async () => {
    failing = true; // which logs a warning
    expect(await plan('--json')).toBe(2);
    const result = JSON.parse(out.join('\n'));
    expect(result.changes).toHaveLength(2);
    expect(result.failedScopes).toHaveLength(1);
    expect(err.join('\n')).toContain('access denied');
  });
});

describe('with GitHub', () => {
  const env = { GITHUB_TOKEN: 'secret' };

  /** An entity repo with one commit and no files. */
  const github = () => {
    const calls: { route: string; params: any }[] = [];
    const request = async (route: string, params: any = {}) => {
      calls.push({ route, params });
      if (route.startsWith('GET')) {
        if (route.endsWith('/pulls')) return { data: [] };
        if (params.ref === 'heads/main') {
          return { data: { object: { sha: 'base' } } };
        }
        if (route.includes('/git/commits/')) {
          return { data: { tree: { sha: 'tree' }, parents: [] } };
        }
        if (route.includes('/git/trees/')) {
          return { data: { tree: [], truncated: false } };
        }
        throw Object.assign(new Error('Not found'), { status: 404 });
      }
      return {
        data: { sha: 'new', number: 7, html_url: 'https://example.com/7' },
      };
    };
    return { calls, client: { request } };
  };
  const writes = (calls: { route: string }[]) =>
    calls.filter(call => !call.route.startsWith('GET'));

  it('only reads for a plan', async () => {
    const { calls, client } = github();
    const createClient = jest.fn(() => client);
    expect(await run(['plan'], { env, createClient })).toBe(2);
    expect(createClient).toHaveBeenCalledWith('secret');
    expect(calls.length).toBeGreaterThan(0);
    expect(writes(calls)).toEqual([]);
  });

  it('opens a pull request', async () => {
    const { calls, client } = github();
    expect(await run(['sync'], { env, createClient: () => client })).toBe(2);
    expect(out.join('\n')).toContain('created: https://example.com/7');
    expect(calls).toContainEqual({
      route: 'POST /repos/{owner}/{repo}/pulls',
      params: expect.objectContaining({
        owner: 'acme',
        repo: 'catalog',
        head: 'cloud-import/test',
        base: 'main',
      }),
    });
  });

  it('changes nothing when nothing is found', async () => {
    buckets = [];
    const { calls, client } = github();
    expect(await run(['sync'], { env, createClient: () => client })).toBe(1);
    expect(err.join('\n')).toContain('Found no resources');
    expect(calls).toEqual([]);
  });

  it('needs a token', async () => {
    expect(await run(['plan'])).toBe(1);
    expect(err.join('\n')).toContain('GITHUB_TOKEN');
  });
});

it('names the package of a missing provider', async () => {
  expect(
    await run(['plan', '--dir', dir], { loadPackage: () => undefined }),
  ).toBe(1);
  expect(err.join('\n')).toContain(
    '@beverts312/backstage-plugin-cloud-resources-import-example',
  );
});

it.each([
  [[], 'plan or sync'],
  [['destroy'], 'plan or sync'],
  [['plan', '--write'], 'plan changes nothing'],
  [['sync', '--json'], 'only for plan'],
  [['sync', '--pr', '--write'], 'either --pr or --write'],
  [['sync', '--dir', '.'], 'needs --write'],
  [['plan', '--nope'], '--nope'],
])('refuses %j', async (args, message) => {
  expect(await run(args)).toBe(1);
  expect(err.join('\n')).toContain(message);
});

it('reports a config that is missing or invalid', async () => {
  await writeFile(config, 'name: Not Valid');
  expect(await plan()).toBe(1);
  expect(err.join('\n')).toContain('Invalid cloud resources import config');
  await rm(config);
  expect(await plan()).toBe(1);
  expect(err.join('\n')).toContain('Could not read the config');
});

it('shows help', async () => {
  expect(await run(['--help'])).toBe(0);
  expect(out.join('\n')).toContain('Usage:');
});
