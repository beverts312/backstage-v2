import { Entity } from '@backstage/catalog-model';
import { asset, LIBRARY, start } from '../__testUtils__/start';

const collection = (name: string): Entity => ({
  ...asset(name),
  kind: 'MediaCollection',
});

async function setup(options?: Parameters<typeof start>[0]) {
  const t = await start(options);
  const create = (body: object = {}) =>
    t.agent.post('/api/media/collections').send({
      title: 'Summer 2026',
      sharing: { owner: 'user:default/jane' },
      ...body,
    });
  const list = async () =>
    (
      await (
        await t.open('library')
      ).list({ prefix: 'collections', recursive: true })
    ).objects;
  return { ...t, create, list };
}

describe('POST /collections', () => {
  it('writes the YAML, and tells the catalog', async () => {
    const { create, read, events, audit } = await setup();
    const { status, body } = await create({
      description: 'By the sea',
      sharing: { owner: 'user:jane', access: { readers: ['Group:Family'] } },
    });
    expect(status).toBe(201);
    const path = 'collections/summer-2026/collection.yaml';
    expect(body).toEqual({
      entityRef: 'mediacollection:default/summer-2026',
      source: `${LIBRARY}: ${path}`,
    });
    expect(await read(path)).toEqual({
      apiVersion: 'media.beverts312.io/v1alpha1',
      kind: 'MediaCollection',
      metadata: {
        name: 'summer-2026',
        title: 'Summer 2026',
        description: 'By the sea',
      },
      spec: {
        owner: 'user:default/jane',
        access: { readers: ['group:default/family'] },
      },
    });
    expect(events.publish).toHaveBeenCalledWith({
      topic: 'media.entities.changed',
      eventPayload: {},
    });
    expect(audit).toEqual([
      {
        id: 'collection-create',
        collection: 'mediacollection:default/summer-2026',
      },
    ]);
  });

  it('never replaces another one, but can have the name of an asset', async () => {
    const { create, put, read } = await setup({
      entities: [collection('taken'), asset('beach')],
    });
    await put('library', 'assets/beach/asset.yaml', 'a: 1');
    await put('library', 'collections/trip/collection.yaml', 'a: 1');
    const refOf = async (title: string) =>
      (await create({ title })).body.entityRef;
    expect(await refOf('Taken')).toMatch(/default\/taken-[0-9a-f]{8}$/);
    expect(await refOf('Trip')).toMatch(/default\/trip-[0-9a-f]{8}$/);
    expect(await refOf('Beach')).toBe('mediacollection:default/beach');
    expect(await read('collections/trip/collection.yaml')).toEqual({ a: 1 });
    const both = await Promise.all([refOf('Same'), refOf('Same')]);
    expect(new Set(both).size).toBe(2);
    expect(await refOf('海')).toMatch(/default\/collection-[0-9a-f]{10}$/);
  });

  it.each([
    ['no title', { title: ' ' }, 'title: Must have a title'],
    ['no owner', { sharing: undefined }, 'sharing: '],
    [
      'an owner that is not there',
      { sharing: { owner: 'user:jnae' } },
      'Nobody could manage this collection',
    ],
    [
      'an empty list',
      { sharing: { owner: 'user:jane', access: { readers: [] } } },
      'sharing.access.readers: Must not be empty',
    ],
    ['an unknown field', { name: 'x' }, 'Unrecognized key'],
  ])('refuses %s', async (_, body, message) => {
    const { create, list, audit } = await setup();
    const answer = await create(body);
    expect(answer.status).toBe(400);
    expect(answer.body.error.message).toContain(message);
    expect(await list()).toEqual([]);
    expect(audit).toEqual([{ id: 'collection-create', error: 'InputError' }]);
  });

  it('needs its permission, and not that to read files', async () => {
    const denied = await setup({ denied: 'media.collection.create' });
    expect((await denied.create()).status).toBe(403);
    expect(await denied.list()).toEqual([]);
    const other = await setup({ denied: 'storage.object.read' });
    expect((await other.create()).status).toBe(201);
  });

  it.each([
    ['there is no entity bucket', {}, 400, 'Set media.defaults.entityBucket'],
    [
      'it is not in the catalog',
      { entityBucket: 'gone' },
      404,
      'There is no bucket resource:default/gone',
    ],
    ['it is public', { entityBucket: 'site' }, 400, 'is public'],
  ])('says so if %s', async (_, defaults, status, message) => {
    const { create } = await setup({ defaults });
    const answer = await create();
    expect(answer.status).toBe(status);
    expect(answer.body.error.message).toContain(message);
  });
});
