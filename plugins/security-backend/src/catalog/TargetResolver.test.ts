import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { NotAllowedError } from '@backstage/errors';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { EntityStore } from '../database/EntityStore';
import { ReportTarget, TargetResolver } from './TargetResolver';
import { testEntity } from './testUtils';

const slug = (repo: string) => ({
  annotations: { 'github.com/project-slug': repo },
});
const externalId = (id: string) => ({ spec: { externalId: id } });

describe('TargetResolver', () => {
  const catalog = catalogServiceMock({
    entities: [
      testEntity('Component', 'web', { ownedBy: ['group:default/SRE'] }),
      testEntity('Component', 'api', {}, slug('acme/api')),
      testEntity('Resource', 'github-api', {}, slug('acme/api')),
      testEntity('Resource', 'github-docs', {}, slug('acme/docs')),
      testEntity('Component', 'mono-a', {}, slug('acme/mono')),
      testEntity('Component', 'mono-b', {}, slug('acme/mono')),
      testEntity('Resource', 'db', {}, externalId('arn:aws:rds:::db:orders')),
      testEntity('Resource', 'fn-1', {}, externalId('arn:aws:lambda:::Fn')),
      testEntity('Resource', 'fn-2', {}, externalId('arn:aws:lambda:::fn')),
      testEntity('Resource', 'logs-1', {}, externalId('logs')),
      testEntity('Resource', 'logs-2', {}, externalId('logs')),
      testEntity('Group', 'sre'),
    ],
  });
  const saveEntity = jest.fn();
  const logger = mockServices.logger.mock();
  const credentials = mockCredentials.service('external:scanner');
  const resolver = new TargetResolver({
    auth: mockServices.auth(),
    catalog,
    entities: { saveEntity } as unknown as EntityStore,
    logger,
  });
  const resolve = (target: ReportTarget) =>
    resolver.resolve(target, { credentials });

  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.restoreAllMocks());

  it.each<[ReportTarget, string]>([
    [{ entityRef: 'component:default/web' }, 'component:default/web'],
    [{ entityRef: 'Component:Web' }, 'component:default/web'],
    [{ externalId: 'arn:aws:rds:::db:orders' }, 'resource:default/db'],
    // Only differs from another one in case.
    [{ externalId: 'arn:aws:lambda:::Fn' }, 'resource:default/fn-1'],
    // The component, not the resource for the repo itself.
    [{ githubRepo: 'acme/api' }, 'component:default/api'],
    [{ githubRepo: 'Acme/API' }, 'component:default/api'],
    // No component, so the repo itself.
    [{ githubRepo: 'acme/docs' }, 'resource:default/github-docs'],
  ])('resolves %j', async (target, expected) => {
    await expect(resolve(target)).resolves.toBe(expected);
  });

  it('puts the entity in the database, with its owners', async () => {
    await resolve({ entityRef: 'component:default/web' });
    expect(saveEntity).toHaveBeenCalledWith({
      entityRef: 'component:default/web',
      ownerRefs: ['group:default/sre'],
    });
  });

  it.each<ReportTarget>([
    { entityRef: 'component:default/none' },
    { externalId: 'none' },
    { externalId: 'arn:aws:lambda:::FN' },
    { githubRepo: 'acme/none' },
  ])('says that nothing matches %j', async target => {
    await expect(resolve(target)).rejects.toMatchObject({
      name: 'NotFoundError',
      message: expect.stringContaining(Object.values(target)[0]),
    });
    expect(saveEntity).not.toHaveBeenCalled();
  });

  it.each<ReportTarget>([
    { entityRef: 'web' },
    { entityRef: 'group:default/sre' },
    { externalId: '' },
    { githubRepo: 'https://github.com/acme/api' },
  ])('refuses %j', async target => {
    await expect(resolve(target)).rejects.toMatchObject({ name: 'InputError' });
  });

  it.each<[ReportTarget, string[]]>([
    [
      { githubRepo: 'acme/mono' },
      ['component:default/mono-a', 'component:default/mono-b'],
    ],
    [
      { externalId: 'logs' },
      ['resource:default/logs-1', 'resource:default/logs-2'],
    ],
  ])('names the candidates for %j', async (target, candidates) => {
    await expect(resolve(target)).rejects.toMatchObject({
      name: 'ConflictError',
      message: expect.stringContaining(
        `matches 2 entities. Use entityRef to say which one: ${candidates.join(
          ', ',
        )}`,
      ),
      candidates,
    });
    expect(saveEntity).not.toHaveBeenCalled();
  });

  it('names only the candidates that the caller may see', async () => {
    jest.spyOn(catalog, 'getEntitiesByRefs').mockResolvedValue({
      items: [undefined, testEntity('Component', 'mono-b')],
    });
    const error = await resolve({ githubRepo: 'acme/mono' }).catch(e => e);
    expect(error.message).toContain('matches 2 entities');
    expect(error.message).not.toContain('mono-a');
    expect(error.candidates).toEqual(['component:default/mono-b']);
    expect(catalog.getEntitiesByRefs).toHaveBeenCalledWith(expect.anything(), {
      credentials,
    });
  });

  it('names none to a token that may not use the catalog, but logs them', async () => {
    jest
      .spyOn(catalog, 'getEntitiesByRefs')
      .mockRejectedValue(new NotAllowedError('not for this plugin'));
    const error = await resolve({ githubRepo: 'acme/mono' }).catch(e => e);
    expect(error.name).toBe('ConflictError');
    expect(error.message).not.toContain('mono-');
    expect(error.candidates).toEqual([]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('component:default/mono-a'),
    );
  });
});
