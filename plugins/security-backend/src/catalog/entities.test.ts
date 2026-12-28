import { applicationMembers, ownersOf, recordOf } from './entities';
import { testEntity } from './testUtils';

describe('ownersOf', () => {
  it('reads ownedBy relations, once each and in lower case', () => {
    const owners = ['group:default/SRE', 'group:default/sre', 'user:default/a'];
    expect(ownersOf(testEntity('Component', 'a', { ownedBy: owners }))).toEqual(
      ['group:default/sre', 'user:default/a'],
    );
    expect(
      ownersOf({ ...testEntity('Component', 'a'), relations: undefined }),
    ).toEqual([]);
  });
});

describe('recordOf', () => {
  it('has the type and vendor in lower case, if they are texts', () => {
    const spec = { type: 'Bucket', vendor: 'AWS' };
    expect(recordOf(testEntity('Resource', 'A', {}, { spec }))).toEqual({
      entityRef: 'resource:default/a',
      ownerRefs: [],
      type: 'bucket',
      vendor: 'aws',
    });
    const odd = testEntity('Resource', 'a', {}, { spec: { type: 1 } });
    expect(recordOf(odd).type).toBeUndefined();
  });
});

describe('applicationMembers', () => {
  const membersOf = (
    entities: Parameters<typeof applicationMembers>[0],
    applicationRef: string,
  ) =>
    applicationMembers(entities)
      .filter(member => member.applicationRef === applicationRef)
      .map(member => member.entityRef);

  const entities = [
    testEntity('System', 'shop', {
      hasPart: ['component:default/web', 'resource:default/bucket'],
    }),
    testEntity('Component', 'web', {
      dependsOn: [
        'resource:default/db',
        'resource:default/bucket',
        'component:default/auth',
        'resource:default/not-in-the-catalog',
      ],
    }),
    testEntity('Component', 'auth'),
    testEntity('Resource', 'db', { dependsOn: ['resource:default/key'] }),
    testEntity('Resource', 'bucket'),
    testEntity('Resource', 'key'),
  ];

  it('has the parts of a system and the resources they depend on, once each', () => {
    expect(membersOf(entities, 'system:default/shop')).toEqual([
      'component:default/web',
      'resource:default/bucket',
      'resource:default/db',
    ]);
  });

  it("has the resources of a component, but not other components or the resources' own", () => {
    expect(membersOf(entities, 'component:default/web')).toEqual([
      'resource:default/bucket',
      'resource:default/db',
    ]);
  });

  it('has nothing for a resource', () => {
    expect(membersOf(entities, 'resource:default/db')).toEqual([]);
  });

  it('leaves out the application itself', () => {
    const loop = [
      testEntity('Component', 'a', { hasPart: ['component:default/a'] }),
    ];
    expect(applicationMembers(loop)).toEqual([]);
  });
});
