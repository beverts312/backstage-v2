import { Entity } from '@backstage/catalog-model';
import { CatalogProcessorResult } from '@backstage/plugin-catalog-node';
import { MediaProcessor } from './MediaProcessor';

const processor = new MediaProcessor();

const asset = (spec: object = {}): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name: 'Beach' },
  spec: {
    type: 'video',
    owner: 'studio',
    files: [
      {
        role: 'original',
        store: 'nas',
        path: 'beach.mp4',
        mimeType: 'video/mp4',
      },
    ],
    ...spec,
  },
});
const collection = (spec: object = {}): Entity => ({
  ...asset(),
  kind: 'MediaCollection',
  metadata: { name: 'Summer' },
  spec: { owner: 'studio', ...spec },
});
const component: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: { name: 'x' },
  spec: { owner: 'Studio' },
};

async function relationsOf(entity: Entity) {
  const results: CatalogProcessorResult[] = [];
  await processor.postProcessEntity(
    entity,
    { type: 'url', target: 'https://example.com/x' },
    r => results.push(r),
  );
  const show = (ref: { kind: string; namespace: string; name: string }) =>
    `${ref.kind}:${ref.namespace}/${ref.name}`.toLowerCase();
  return results.map(r =>
    r.type === 'relation'
      ? `${show(r.relation.source)} ${r.relation.type} ${show(
          r.relation.target,
        )}`
      : r,
  );
}

describe('preProcessEntity', () => {
  it('stores refs in full, and leaves the rest', async () => {
    const entity = asset({ access: { readers: ['User:Jane'] } });
    expect(await processor.preProcessEntity(entity)).toEqual({
      ...entity,
      spec: {
        ...entity.spec,
        owner: 'group:default/studio',
        access: { readers: ['user:default/jane'] },
      },
    });
  });

  it('leaves invalid assets and other kinds as they are', async () => {
    const invalid = asset({ type: 'book' });
    expect(await processor.preProcessEntity(invalid)).toBe(invalid);
    expect(await processor.preProcessEntity(component)).toBe(component);
  });
});

describe('validateEntityKind', () => {
  it('accepts valid assets, and leaves other kinds to others', async () => {
    await expect(processor.validateEntityKind(asset())).resolves.toBe(true);
    await expect(processor.validateEntityKind(component)).resolves.toBe(false);
  });

  it('says everything that is wrong with an asset', async () => {
    await expect(
      processor.validateEntityKind(asset({ type: 'book', files: [] })),
    ).rejects.toThrow(/^Invalid media asset: spec\.type: .*; spec\.files: /);
  });
});

describe('a collection', () => {
  it('gets its refs in full', async () => {
    const { spec } = await processor.preProcessEntity(
      collection({ access: { editors: ['User:Jane'] } }),
    );
    expect(spec).toEqual({
      owner: 'group:default/studio',
      access: { editors: ['user:default/jane'] },
    });
  });

  it('is validated', async () => {
    await expect(processor.validateEntityKind(collection())).resolves.toBe(
      true,
    );
    await expect(
      processor.validateEntityKind(collection({ access: { readers: [] } })),
    ).rejects.toThrow(
      /^Invalid media collection: spec\.access\.readers: Must not be empty/,
    );
  });
});

describe('postProcessEntity', () => {
  it('relates an asset to its owner and system, on both ends', async () => {
    expect(await relationsOf(asset({ system: 'film' }))).toEqual([
      'mediaasset:default/beach ownedBy group:default/studio',
      'group:default/studio ownerOf mediaasset:default/beach',
      'mediaasset:default/beach partOf system:default/film',
      'system:default/film hasPart mediaasset:default/beach',
    ]);
  });

  it('relates an asset to what it is about, once', async () => {
    const relatedTo = ['place:house', 'user:people/jane', 'Place:House'];
    expect((await relationsOf(asset({ relatedTo }))).slice(2)).toEqual([
      'mediaasset:default/beach relatedTo place:default/house',
      'place:default/house hasMedia mediaasset:default/beach',
      'mediaasset:default/beach relatedTo user:people/jane',
      'user:people/jane hasMedia mediaasset:default/beach',
    ]);
  });

  it('puts nothing about a restricted asset on other entities', async () => {
    expect(
      await relationsOf(
        asset({
          system: 'film',
          relatedTo: ['place:house'],
          access: { readers: ['user:jane'] },
        }),
      ),
    ).toEqual([
      'mediaasset:default/beach ownedBy group:default/studio',
      'mediaasset:default/beach partOf system:default/film',
      'mediaasset:default/beach relatedTo place:default/house',
    ]);
  });

  it('relates a collection to its owner, and hides a restricted one there', async () => {
    const own = 'mediacollection:default/summer ownedBy group:default/studio';
    expect(await relationsOf(collection())).toEqual([
      own,
      'group:default/studio ownerOf mediacollection:default/summer',
    ]);
    expect(
      await relationsOf(collection({ access: { readers: ['user:jane'] } })),
    ).toEqual([own]);
  });

  it('does nothing to other entities', async () => {
    expect(await relationsOf(component)).toEqual([]);
  });
});
