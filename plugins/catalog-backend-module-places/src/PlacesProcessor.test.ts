import { mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { CatalogProcessorResult } from '@backstage/plugin-catalog-node';
import { PlacesProcessor } from './PlacesProcessor';

const logger = mockServices.logger.mock();
const processor = new PlacesProcessor(logger);

const place = (spec: object, namespace?: string): Entity => ({
  apiVersion: 'places.beverts312.io/v1alpha1',
  kind: 'Place',
  metadata: { name: 'Self', namespace },
  spec: { owner: 'home', ...spec },
});
const item = (locatedIn?: string, kind = 'Component'): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: {
    name: 'nas',
    annotations: locatedIn
      ? { 'places.beverts312.io/located-in': locatedIn }
      : {},
  },
});

async function run(entity: Entity) {
  const results: CatalogProcessorResult[] = [];
  await processor.postProcessEntity(
    entity,
    { type: 'url', target: 'https://example.com/x' },
    r => results.push(r),
  );
  const show = (ref: { kind: string; namespace: string; name: string }) =>
    `${ref.kind}:${ref.namespace}/${ref.name}`.toLowerCase();
  return {
    relations: results.flatMap(r =>
      r.type === 'relation'
        ? `${show(r.relation.source)} ${r.relation.type} ${show(
            r.relation.target,
          )}`
        : [],
    ),
    errors: results.flatMap(r => (r.type === 'error' ? r.error.message : [])),
  };
}

describe('validateEntityKind', () => {
  it('accepts valid places, and leaves other kinds to others', async () => {
    await expect(
      processor.validateEntityKind(place({ type: 'building' })),
    ).resolves.toBe(true);
    await expect(processor.validateEntityKind(item())).resolves.toBe(false);
  });

  it('says everything that is wrong with a place', async () => {
    await expect(
      processor.validateEntityKind(place({ type: 'room', floor: 1 })),
    ).rejects.toThrow(/^Invalid place: spec\.parent: .*; spec\.floor: /);
  });
});

describe('measurements in a place', () => {
  const warnings = () => logger.warn.mock.calls.map(([message]) => message);
  const validate = (spec: object) =>
    processor.validateEntityKind(place({ type: 'building', ...spec }));
  beforeEach(() => logger.warn.mockClear());

  it('are accepted, with one warning that names them', async () => {
    const written = { units: 'ft', floors: [{ id: 'up', height: 8 }] };
    await expect(validate(written)).resolves.toBe(true);
    await validate(written);
    expect(warnings()).toEqual([
      expect.stringMatching(
        /^place:default\/self .*: spec\.units, spec\.floors\[\]\.height$/,
      ),
    ]);
    // Again if they were gone and come back.
    await validate({});
    await validate(written);
    expect(warnings()).toHaveLength(2);
  });

  it('are not warned about if there are none', async () => {
    await validate({ floors: [{ id: 'up' }], contents: [{ ref: 'lamp' }] });
    expect(warnings()).toEqual([]);
  });
});

describe('postProcessEntity', () => {
  it('relates a building to its owner and contents', async () => {
    const { relations, errors } = await run(
      place({
        type: 'building',
        contents: [{ ref: 'thermostat' }, { ref: 'component:other/alarm' }],
      }),
    );
    expect(errors).toEqual([]);
    expect(relations).toEqual([
      'place:default/self ownedBy group:default/home',
      'group:default/home ownerOf place:default/self',
      'resource:default/thermostat partOf place:default/self',
      'place:default/self hasPart resource:default/thermostat',
      'component:other/alarm partOf place:default/self',
      'place:default/self hasPart component:other/alarm',
    ]);
  });

  it('relates an outdoor place as a room', async () => {
    const spec = { parent: 'house', contents: [{ ref: 'grill' }] };
    const yard = await run(place({ type: 'outdoor', ...spec }));
    expect(yard.errors).toEqual([]);
    expect(yard.relations).toContain(
      'place:default/self partOf place:default/house',
    );
    expect(yard.relations).toContain(
      'resource:default/grill partOf place:default/self',
    );
    expect(yard).toEqual(await run(place({ type: 'room', ...spec })));
  });

  it("relates a room to its building, in the room's namespace", async () => {
    const { relations } = await run(
      place({ type: 'room', parent: 'house', owner: 'user:default/a' }, 'work'),
    );
    expect(relations).toEqual([
      'place:work/self ownedBy user:default/a',
      'user:default/a ownerOf place:work/self',
      'place:work/self partOf place:work/house',
      'place:work/house hasPart place:work/self',
    ]);
  });

  it.each(['Component', 'Resource', 'User'])(
    'puts a %s in the place its annotation names',
    async kind => {
      const { relations } = await run(item('office', kind));
      const ref = `${kind.toLowerCase()}:default/nas`;
      expect(relations).toEqual([
        `${ref} partOf place:default/office`,
        `place:default/office hasPart ${ref}`,
      ]);
    },
  );

  it('does nothing to other entities', async () => {
    expect(await run(item())).toEqual({ relations: [], errors: [] });
  });

  it('reports an annotation that is not a place', async () => {
    const { relations, errors } = await run(item('system:office'));
    expect(relations).toEqual([]);
    expect(errors).toEqual([expect.stringContaining('must be a Place')]);
  });

  it('refuses to put a place in itself', async () => {
    const { relations, errors } = await run(
      place({
        type: 'room',
        parent: 'self',
        contents: [{ ref: 'place:self' }],
      }),
    );
    expect(relations.filter(r => /partOf|hasPart/.test(r))).toEqual([]);
    expect(errors).toEqual([
      "spec.parent: A place can't be in itself",
      "spec.contents.0.ref: A place can't be in itself",
    ]);
  });
});
