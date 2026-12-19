import { parseImportConfig } from './config';
import { MissingProviderError, discoverResources } from './discovery';
import { CloudProvider, DiscoveredResource, DiscoveryScope } from './types';

const logger = { info: jest.fn(), warn: jest.fn() };

const resource = (
  externalId: string,
  overrides: Partial<DiscoveredResource> = {},
): DiscoveredResource => ({
  vendor: 'aws',
  type: 'bucket',
  externalId,
  name: externalId,
  ...overrides,
});

function provider(
  byScope: Record<string, DiscoveredResource[] | Error>,
  options: { scopesError?: Error } = {},
): CloudProvider & { seenTypes: string[][] } {
  const seenTypes: string[][] = [];
  return {
    vendor: 'aws',
    seenTypes,
    mappings: [
      { vendor: 'aws', type: 'bucket', managedFields: [] },
      { vendor: 'aws', type: 'vm', managedFields: [], optIn: true },
    ],
    async scopes() {
      if (options.scopesError) throw options.scopesError;
      return Object.keys(byScope).map(id => ({ id }));
    },
    async *discover(_source, scope: DiscoveryScope, ctx) {
      seenTypes.push(ctx.types);
      const result = byScope[scope.id];
      if (result instanceof Error) {
        yield resource('partial');
        throw result;
      }
      yield* result;
    },
  };
}

const config = (source: Record<string, unknown> = {}, extra = {}) =>
  parseImportConfig({
    name: 'test',
    repo: { owner: 'o', name: 'r' },
    defaults: { owner: 'group:default/platform' },
    sources: [{ vendor: 'aws', ...source }],
    ...extra,
  });

describe('discoverResources', () => {
  beforeEach(() => jest.clearAllMocks());

  it('runs every scope and records the ones that fail', async () => {
    const result = await discoverResources({
      config: config(),
      providers: [
        provider({
          a: [resource('one')],
          b: new Error('AccessDenied'),
          c: [resource('two')],
        }),
      ],
      logger,
    });
    expect(result.resources.map(r => r.externalId)).toEqual([
      'one',
      'partial',
      'two',
    ]);
    expect(result.sources[0].scopes.map(s => s.id)).toEqual(['a', 'b', 'c']);
    expect(result.sources[0].failures).toEqual([
      { scope: { id: 'b' }, error: new Error('AccessDenied') },
    ]);
    expect(logger.warn).toHaveBeenCalledWith('Could not scan b: AccessDenied');
  });

  it('records a source whose scopes cannot be listed as failed', async () => {
    const result = await discoverResources({
      config: config(),
      providers: [provider({}, { scopesError: new Error('expired token') })],
      logger,
    });
    expect(result.sources[0].failures).toEqual([
      {
        scope: { id: '*', description: 'all of aws' },
        error: new Error('expired token'),
      },
    ]);
  });

  it('drops types the source does not cover, and passes the types on', async () => {
    const p = provider({
      a: [resource('b1'), resource('vm1', { type: 'vm' })],
    });
    const result = await discoverResources({
      config: config(),
      providers: [p],
      logger,
    });
    expect(result.resources.map(r => r.externalId)).toEqual(['b1']);
    expect(result.sources[0].types).toEqual(['bucket']);
    expect(p.seenTypes).toEqual([['bucket']]);
  });

  it('applies global and source excludes', async () => {
    const result = await discoverResources({
      config: config(
        { exclude: [{ name: 'tmp-*' }] },
        { exclude: [{ tags: { import: 'false' } }] },
      ),
      providers: [
        provider({
          a: [
            resource('keep'),
            resource('tmp-1'),
            resource('tagged', { tags: { import: 'false' } }),
          ],
        }),
      ],
      logger,
    });
    expect(result.resources.map(r => r.externalId)).toEqual(['keep']);
  });

  it('keeps the first of a resource found twice', async () => {
    const result = await discoverResources({
      config: config(),
      providers: [
        provider({
          a: [resource('x', { region: 'first' })],
          b: [resource('x', { region: 'second' })],
        }),
      ],
      logger,
    });
    expect(result.resources).toEqual([resource('x', { region: 'first' })]);
  });

  it('fails when a source has no provider', async () => {
    await expect(
      discoverResources({ config: config(), providers: [], logger }),
    ).rejects.toThrow(MissingProviderError);
    await expect(
      discoverResources({ config: config(), providers: [], logger }),
    ).rejects.toThrow(/cloud-resources-import-aws/);
  });

  it('stops when aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      discoverResources({
        config: config(),
        providers: [provider({ a: [] })],
        logger,
        signal: controller.signal,
      }),
    ).rejects.toThrow();
  });
});
