import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { isFor, readWorkflows } from './config';

const read = (workflows?: object) =>
  readWorkflows(new ConfigReader(workflows ? { media: { workflows } } : {}));
const own = { title: 'Mine', workflowType: 'mine', taskQueue: 'q' };

const asset = (type: string, mimeType: string, spec: object = {}): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name: 'a', tags: ['drone'] },
  spec: {
    type,
    files: [{ role: 'original', store: 'nas', path: 'a', mimeType }],
    ...spec,
  } as any,
});
const idsFor = (
  workflows: object | undefined,
  entity: Entity,
  claims = ['user:default/jane'],
) =>
  read(workflows)
    .filter(workflow => isFor(workflow, entity, claims))
    .map(({ id }) => id);

describe('readWorkflows', () => {
  it('has three without any config, for the assets they can work with', () => {
    expect(read().map(({ taskQueue }) => taskQueue)).toEqual(
      Array(3).fill('media'),
    );
    const all = ['proxy', 'thumbnail', 'metadata'];
    expect(idsFor(undefined, asset('image', 'image/jpeg'))).toEqual(all);
    expect(idsFor(undefined, asset('video', 'video/mp4'))).toEqual(all);
    expect(idsFor(undefined, asset('audio', 'audio/mpeg'))).toEqual([
      'metadata',
    ]);
    expect(idsFor(undefined, asset('image', 'image/svg+xml'))).toEqual([]);
  });

  it('changes, turns off and adds workflows', () => {
    const workflows = read({
      proxy: { enabled: false },
      thumbnail: { title: 'Cover' },
      mine: own,
    });
    expect(workflows.map(({ id, title }) => [id, title])).toEqual([
      ['thumbnail', 'Cover'],
      ['metadata', 'Extract metadata'],
      ['mine', 'Mine'],
    ]);
    expect(workflows[0].workflowType).toBe('generateThumbnailWorkflow');
    expect(workflows[2]).toMatchObject({
      namespace: 'default',
      taskQueue: 'q',
    });
  });

  it('has none that are automatic unless the config says so', () => {
    const automatic = (workflows?: object) =>
      read(workflows).flatMap(({ id, isAutomatic }) => (isAutomatic ? id : []));
    expect(automatic()).toEqual([]);
    expect(
      automatic({
        proxy: { automatic: true, enabled: false },
        thumbnail: { automatic: true },
        mine: { ...own, automatic: true },
      }),
    ).toEqual(['thumbnail', 'mine']);
  });

  it.each([
    [{ mine: { ...own, title: undefined } }, 'mine.title'],
    [{ mine: { ...own, taskQueue: undefined } }, 'mine.taskQueue'],
    [{ mine: { ...own, workflowType: undefined } }, 'mine.workflowType'],
    [{ mine: { ...own, allows: [] } }, "'allows'"],
    [{ mine: { ...own, allow: [] } }, 'mine.allow'],
    [{ mine: { ...own, allow: ['jane'] } }, "'jane'"],
    [{ mine: { ...own, allow: ['component:x'] } }, "'component:x'"],
    [
      { mine: { ...own, filter: { 'spec.type': { $in: 'x' } } } },
      'mine.filter',
    ],
    [{ a_b: own }, 'a_b'],
    [{ proxy: { automatic: 'nope' } }, 'media.workflows.proxy.automatic'],
    [
      { proxy: { enabled: false, automatic: 'x' } },
      'media.workflows.proxy.automatic',
    ],
  ])('refuses %j', (workflows, message) => {
    expect(() => read(workflows)).toThrow(message);
  });
});

describe('isFor', () => {
  it('goes by users and groups', () => {
    const only = (allow: string[]) =>
      idsFor({ mine: { ...own, allow } }, asset('audio', 'audio/mpeg'), [
        'user:default/jane',
        'group:default/studio',
      ]).includes('mine');
    expect(only(['user:jane'])).toBe(true);
    expect(only(['group:default/Studio'])).toBe(true);
    expect(only(['user:default/kim', 'group:default/admins'])).toBe(false);
  });

  it.each([
    [{ 'spec.type': 'video' }, false],
    [{ 'spec.type': { $in: ['video', 'image'] } }, true],
    [{ 'spec.files': { $contains: { mimeType: 'image/heic' } } }, true],
    [{ 'spec.files': { $contains: { mimeType: 'image/jpeg' } } }, false],
    [{ 'metadata.tags': { $contains: 'drone' } }, true],
    [{ 'spec.metadata.camera': 'google pixel' }, true],
    [{ 'spec.metadata.location': { $exists: false } }, true],
    [{ $not: { 'spec.metadata.camera': { $hasPrefix: 'Google' } } }, false],
  ])('goes by any field: %j', (filter, expected) => {
    const entity = asset('image', 'image/heic', {
      metadata: { camera: 'Google Pixel' },
    });
    expect(idsFor({ mine: { ...own, filter } }, entity).includes('mine')).toBe(
      expected,
    );
  });

  it('never lets a built-in one run on what it cannot work with', () => {
    expect(
      idsFor(
        { proxy: { filter: { 'spec.type': 'audio' } } },
        asset('audio', 'audio/mpeg'),
      ),
    ).toEqual(['metadata']);
  });
});
