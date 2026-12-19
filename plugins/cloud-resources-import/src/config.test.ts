import { ImportConfigError, parseImportConfig } from './config';

const minimal = {
  name: 'prod-clouds',
  repo: { owner: 'beverts312', name: 'catalog' },
  defaults: { owner: 'group:default/platform' },
  sources: [{ vendor: 'cloudflare', accounts: ['abc123'] }],
};

describe('parseImportConfig', () => {
  it('fills in defaults', () => {
    const config = parseImportConfig(minimal);
    expect(config.repo).toEqual({
      owner: 'beverts312',
      name: 'catalog',
      branch: 'main',
      path: 'cloud-resources',
    });
    expect(config.defaults.namespace).toBe('default');
    expect(config.mapping).toEqual({});
    expect(config.exclude).toEqual([]);
    expect(config.deletion.maxDeletePercent).toBe(25);
  });

  it('keeps provider options on sources', () => {
    const config = parseImportConfig({
      ...minimal,
      sources: [
        {
          vendor: 'aws',
          organization: true,
          regions: ['us-east-1'],
          types: ['bucket'],
        },
      ],
    });
    expect(config.sources[0]).toEqual({
      vendor: 'aws',
      organization: true,
      regions: ['us-east-1'],
      types: ['bucket'],
    });
  });

  it('trims slashes from the repo path', () => {
    expect(
      parseImportConfig({
        ...minimal,
        repo: { ...minimal.repo, path: '/infra/cloud/' },
      }).repo.path,
    ).toBe('infra/cloud');
  });

  it('lists every problem', () => {
    const error = (() => {
      try {
        parseImportConfig({
          name: 'Prod Clouds',
          repo: { owner: 'beverts312' },
          defaults: {},
          sources: [],
          exclude: [{}],
        });
      } catch (e) {
        return e;
      }
      return undefined;
    })();
    expect(error).toBeInstanceOf(ImportConfigError);
    const message = (error as Error).message;
    expect(message).toContain('name:');
    expect(message).toContain('repo.name');
    expect(message).toContain('defaults.owner');
    expect(message).toContain('sources');
    expect(message).toContain('exclude.0');
  });

  it('checks maxDeletePercent', () => {
    expect(() =>
      parseImportConfig({ ...minimal, deletion: { maxDeletePercent: 150 } }),
    ).toThrow(/deletion.maxDeletePercent/);
  });
});
