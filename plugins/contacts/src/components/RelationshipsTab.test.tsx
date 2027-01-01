import { Entity } from '@backstage/catalog-model';
import { identityApiRef } from '@backstage/frontend-plugin-api';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  buildRelationshipGraph,
  getRelationshipSource,
  RelationshipFilters,
} from '../relationshipGraph';
import { layoutRelationships } from '../relationshipLayout';
import { RelationshipsTab } from './RelationshipsTab';

const user = (
  ref: string,
  relations: [type: string, targetRef: string][] = [],
  relationships: object[] = [],
): Entity => {
  const [namespace, name] = ref.split('/');
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'User',
    metadata: { namespace, name },
    spec: {
      profile: { displayName: `${name} Example` },
      memberOf: [],
      relationships,
    },
    relations: relations.map(([type, targetRef]) => ({ type, targetRef })),
  };
};

const ALICE = 'user:default/alice';
const ENTITIES = [
  user('default/alice'),
  user('people/jane', [
    ['personChild', ALICE],
    ['personColleague', ALICE],
    ['personSpouse', 'user:people/john'],
    ['personFriend', 'user:people/gone'],
  ]),
  user(
    'people/john',
    [
      ['personSpouse', 'user:people/jane'],
      ['personOther', 'user:people/sam'],
      ['personFriend', ALICE],
    ],
    [{ type: 'other', target: 'user:people/sam', label: 'climbing partner' }],
  ),
  user('people/sam', [['personOther', 'user:people/john']]),
  // Only know each other.
  user('people/kim', [['personFriend', 'user:people/tim']]),
  user('people/tim', [['personFriend', 'user:people/kim']]),
];

const render = (catalog: Partial<typeof catalogApiRef.T>, query = '') =>
  renderInTestApp(
    <TestApiProvider
      apis={[
        [catalogApiRef, catalog as any],
        [
          identityApiRef,
          {
            getBackstageIdentity: async () => ({ userEntityRef: ALICE }),
          } as any,
        ],
      ]}
    >
      <RelationshipsTab />
    </TestApiProvider>,
    {
      initialRouteEntries: [`/${query}`],
      mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
    },
  );

const getGraph = async (
  userRef: string,
  filters: Partial<RelationshipFilters> = {},
) =>
  buildRelationshipGraph(
    await getRelationshipSource(
      userRef,
      catalogApiMock({ entities: ENTITIES }),
    ),
    { types: [], toUser: [], ...filters },
  );

describe('relationshipGraph', () => {
  it('has each pair once, with what the further one is to the nearer', async () => {
    const { nodes, edges } = await getGraph('User:default/Alice');
    expect(nodes.map(({ id }) => id)).toEqual([
      ALICE,
      'user:people/jane',
      'user:people/john',
      'user:people/gone',
      'user:people/sam',
    ]);
    expect(nodes.filter(node => node.isSelf)).toEqual([nodes[0]]);
    expect(nodes.filter(node => !node.isInCatalog)).toEqual([nodes[3]]);
    expect(edges[0].types).toEqual(['parent', 'colleague']);
    expect(edges.map(e => `${e.from} ${e.to} ${e.label}`)).toEqual([
      // Alice is the child of Jane, so Jane is her parent.
      'user:default/alice user:people/jane Parent, Colleague',
      'user:default/alice user:people/john Friend',
      'user:people/jane user:people/john Spouse',
      'user:people/jane user:people/gone Friend',
      'user:people/john user:people/sam climbing partner',
    ]);
  });

  it('copes with a user who is not in the catalog', async () => {
    expect(await getGraph('user:default/guest')).toEqual({
      nodes: [
        {
          id: 'user:default/guest',
          name: 'guest',
          isSelf: true,
          isInCatalog: false,
          isExpanded: true,
          hiddenCount: 0,
        },
      ],
      edges: [],
    });
  });

  it.each<[string, Partial<RelationshipFilters>, string[]]>([
    [
      'only has relationships of some types',
      { types: ['friend', 'parent'] },
      ['alice jane Parent', 'alice john Friend', 'jane gone Friend'],
    ],
    [
      'has the same for both sides of a relationship',
      { types: ['child'] },
      ['alice jane Parent'],
    ],
    [
      'goes by what those the user knows are to them',
      { toUser: ['colleague'] },
      [
        'alice jane Colleague',
        'jane john Spouse',
        'jane gone Friend',
        'john sam climbing partner',
      ],
    ],
    ['tells a parent from a child there', { toUser: ['child'] }, []],
    [
      'stops at whom the user knows',
      { expanded: [] },
      ['alice jane Parent, Colleague', 'alice john Friend', 'jane john Spouse'],
    ],
    [
      'goes on from those who are expanded',
      // Nobody leads to Kim.
      { expanded: ['user:people/john', 'user:people/kim'] },
      [
        'alice jane Parent, Colleague',
        'alice john Friend',
        'jane john Spouse',
        'john sam climbing partner',
      ],
    ],
    [
      'combines all of them',
      {
        types: ['colleague', 'spouse'],
        toUser: ['colleague'],
        expanded: ['user:people/jane'],
      },
      ['alice jane Colleague', 'jane john Spouse'],
    ],
  ])('%s', async (_, filters, expected) => {
    const { nodes, edges } = await getGraph(ALICE, filters);
    const short = (ref: string) => ref.split('/')[1];
    expect(
      edges.map(e => `${short(e.from)} ${short(e.to)} ${e.label}`),
    ).toEqual(expected);
    // Nobody is left without a connection, except the user.
    expect(nodes).toHaveLength(
      new Set([ALICE, ...edges.flatMap(e => [e.from, e.to])]).size,
    );
  });

  it('counts whom someone knows that are not shown', async () => {
    const counts = async (filters: Partial<RelationshipFilters>) =>
      (await getGraph(ALICE, filters)).nodes.map(node => node.hiddenCount);
    expect(await counts({ expanded: [] })).toEqual([0, 1, 1]);
    expect(await counts({ expanded: ['user:people/jane'] })).toEqual([
      0, 0, 1, 0,
    ]);
    // Sam is not a friend of John.
    expect(await counts({ expanded: [], types: ['friend'] })).toEqual([0, 0]);
  });

  describe('with siblings and cousins', () => {
    const JACK = 'user:people/jack';
    const CLAUDIA = 'user:people/claudia';
    const getEdges = async (
      jackToClaudia: [string, string][],
      filters: Partial<RelationshipFilters> = {},
      brittToAlice: [string, string][] = [],
    ) => {
      const source = await getRelationshipSource(
        ALICE,
        catalogApiMock({
          entities: [
            user('people/jack', [['personChild', ALICE], ...jackToClaudia]),
            user('people/claudia', [['personParent', 'user:people/rose']]),
            user('people/britt', [
              ['personParent', CLAUDIA],
              ['personCousin', ALICE],
              ...brittToAlice,
            ]),
          ],
        }),
      );
      return buildRelationshipGraph(source, {
        types: [],
        toUser: [],
        ...filters,
      }).edges.map(
        e => `${e.from.split('/')[1]} ${e.to.split('/')[1]} ${e.label}`,
      );
    };
    const COUSIN = 'alice britt Cousin';

    it.each<[string, [string, string][]]>([
      ['are siblings', [['personSibling', CLAUDIA]]],
      ['have the same parent', [['personParent', 'user:people/rose']]],
    ])('has no line between them if their parents %s', async (_, relations) => {
      const edges = await getEdges(relations);
      expect(edges).toContain('alice jack Parent');
      expect(edges).toContain('britt claudia Parent');
      expect(edges).not.toContain(COUSIN);
    });

    it('has one if the graph does not show how they are cousins', async () => {
      const siblings: [string, string][] = [['personSibling', CLAUDIA]];
      expect(await getEdges([])).toContain(COUSIN);
      expect(await getEdges(siblings, { expanded: [] })).toContain(COUSIN);
      expect(await getEdges(siblings, { expanded: [JACK] })).not.toContain(
        COUSIN,
      );
      expect(await getEdges(siblings, { types: ['cousin'] })).toEqual([COUSIN]);
      expect(await getEdges(siblings, { toUser: ['cousin'] })).toContain(
        COUSIN,
      );
    });

    it('has no line between siblings if it has a parent of both', async () => {
      const SIBLING = 'jack claudia Sibling';
      const sibling: [string, string] = ['personSibling', CLAUDIA];
      const both: [string, string][] = [
        sibling,
        ['personParent', 'user:people/rose'],
      ];
      expect(await getEdges([sibling])).toContain(SIBLING);
      const edges = await getEdges(both);
      expect(edges).toContain('jack rose Parent');
      expect(edges).toContain('rose claudia Child');
      expect(edges).not.toContain(SIBLING);
      // Cousins are still seen to be that.
      expect(edges).not.toContain(COUSIN);
      expect(await getEdges(both, { types: ['sibling', 'cousin'] })).toEqual([
        COUSIN,
      ]);
      expect(
        await getEdges(both, {
          types: ['parent', 'sibling'],
          expanded: [],
        }),
      ).toEqual(['alice jack Parent']);
    });

    it('keeps what else they are to each other', async () => {
      expect(
        await getEdges([['personSibling', CLAUDIA]], {}, [
          ['personFriend', ALICE],
        ]),
      ).toContain('alice britt Friend');
    });
  });

  it('has what a service provider does instead of the type', async () => {
    const pat = user(
      'people/pat',
      [['personClient', ALICE]],
      [{ type: 'client', target: ALICE, service: 'Plumber' }],
    );
    const source = await getRelationshipSource(
      ALICE,
      catalogApiMock({ entities: [pat] }),
    );
    const { edges } = buildRelationshipGraph(source, { types: [], toUser: [] });
    expect(edges).toMatchObject([
      { from: ALICE, to: 'user:people/pat', label: 'Plumber' },
    ]);
  });

  describe('with friends who met through someone', () => {
    /** Each is `who knows [type, whom, through]`. */
    const getEdges = async (
      people: Record<string, [string, string, string?][]>,
      filters: Partial<RelationshipFilters> = {},
    ) => {
      const refOf = (name: string) =>
        name === 'alice' ? ALICE : `user:people/${name}`;
      const source = await getRelationshipSource(
        ALICE,
        catalogApiMock({
          entities: Object.entries(people).map(([name, known]) =>
            user(
              `people/${name}`,
              known.map(([type, other]) => [
                `person${type[0].toUpperCase()}${type.slice(1)}`,
                refOf(other),
              ]),
              known.map(([type, other, through]) => ({
                type,
                target: refOf(other),
                ...(through && { met: 'friend', metThrough: refOf(through) }),
              })),
            ),
          ),
        }),
      );
      const graph = buildRelationshipGraph(source, {
        types: [],
        toUser: [],
        ...filters,
      });
      // Everyone still has a place.
      expect(layoutRelationships(graph).boxes.size).toBe(graph.nodes.length);
      return graph.edges.map(
        e => `${e.from.split('/')[1]} ${e.to.split('/')[1]} ${e.label}`,
      );
    };
    const BOB: [string, string, string?] = ['friend', 'alice', 'jane'];

    it('connects them through that one', async () => {
      const expected = ['alice jane Friend', 'bob jane Friend'];
      const jane: [string, string][] = [['friend', 'alice']];
      const sorted = async (...args: Parameters<typeof getEdges>) =>
        (await getEdges(...args)).map(e =>
          e === 'jane bob Friend' ? 'bob jane Friend' : e,
        );
      expect(await sorted({ jane, bob: [BOB, ['friend', 'jane']] })).toEqual(
        expected,
      );
      // Also if it isn't written that those two know each other, or not expanded.
      expect(await sorted({ jane, bob: [BOB] })).toEqual(expected);
      expect(await sorted({ jane, bob: [BOB] }, { expanded: [] })).toEqual(
        expected,
      );
    });

    it('goes on through several', async () => {
      const edges = await getEdges({
        jane: [['friend', 'alice']],
        bob: [BOB],
        carl: [['friend', 'alice', 'bob']],
      });
      expect(edges).toEqual([
        'alice jane Friend',
        'jane bob Friend',
        'bob carl Friend',
      ]);
    });

    it('keeps the line if that one is not connected to the user', async () => {
      const line = 'alice bob Friend';
      expect(await getEdges({ bob: [BOB] })).toEqual([line]);
      const jane: [string, string][] = [['colleague', 'alice']];
      expect(
        await getEdges({ jane, bob: [BOB] }, { types: ['friend'] }),
      ).toEqual([line]);
    });

    it('leaves nobody alone if two met through each other', async () => {
      const edges = await getEdges({
        jane: [['friend', 'alice', 'bob']],
        bob: [BOB],
      });
      expect(edges).toHaveLength(2);
      expect(edges.some(edge => edge.startsWith('alice'))).toBe(true);
    });

    it('keeps what else they are to each other', async () => {
      expect(
        await getEdges({
          jane: [['friend', 'alice']],
          bob: [BOB, ['colleague', 'alice']],
        }),
      ).toContain('alice bob Colleague');
    });
  });

  it('has the dates of a relationship, whoever has them', async () => {
    const source = await getRelationshipSource(
      ALICE,
      catalogApiMock({
        entities: [
          user(
            'people/kim',
            [
              ['personSpouse', ALICE],
              ['personFriend', 'user:people/tim'],
            ],
            [
              { type: 'spouse', target: ALICE, start: '2010', end: '2015-06' },
              { type: 'friend', target: 'user:people/tim' },
            ],
          ),
          user(
            'people/tim',
            [['personFriend', 'user:people/kim']],
            [{ type: 'friend', target: 'user:people/kim', start: '2001' }],
          ),
        ],
      }),
    );
    expect(buildRelationshipGraph(source).edges).toEqual([
      expect.objectContaining({
        label: 'Former spouse',
        details: 'Former spouse: 2010 – June 2015',
      }),
      expect.objectContaining({
        label: 'Friend',
        details: 'Friend: Since 2001',
      }),
    ]);
  });
});

describe('RelationshipsTab', () => {
  const ALL = '?expanded=user:people/jane,user:people/john';
  const toggle = (name: string) =>
    screen.findByRole('button', { name: `Relationships of ${name} Example` });

  beforeEach(() => localStorage.clear());

  it('links to those in the catalog', async () => {
    await render(catalogApiMock({ entities: ENTITIES }), ALL);
    expect(await screen.findByLabelText('jane Example')).toHaveAttribute(
      'href',
      '/catalog/people/user/jane',
    );
    expect(screen.getByLabelText('alice Example (you)')).toBeInTheDocument();
    expect(screen.getByText('gone')).toBeInTheDocument();
    expect(screen.queryByLabelText('gone')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('kim Example')).not.toBeInTheDocument();
    expect(await screen.findByText('climbing partner')).toBeInTheDocument();
  });

  it('has one line with two arrows between spouses', async () => {
    await render(catalogApiMock({ entities: ENTITIES }), ALL);
    const graph = await screen.findByRole('group', {
      name: 'Relationship graph',
    });
    // One for each pair, of whom only Jane and John are spouses.
    expect(graph.querySelectorAll('path[marker-end]')).toHaveLength(5);
    expect(graph.querySelectorAll('path[marker-start]')).toHaveLength(1);
  });

  it('shows whom the user knows, and more of those who are expanded', async () => {
    await render(catalogApiMock({ entities: ENTITIES }));
    const john = await toggle('john');
    expect(john).toHaveAttribute('aria-expanded', 'false');
    expect(john).toHaveTextContent('+1');
    expect(screen.queryByText('climbing partner')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Relationships of alice/ }),
    ).not.toBeInTheDocument();

    await userEvent.click(john);
    expect(await screen.findByText('climbing partner')).toBeInTheDocument();
    expect(screen.queryByText('gone')).not.toBeInTheDocument();
    expect(await toggle('john')).toHaveAttribute('aria-expanded', 'true');
    // Nobody else is known to Sam.
    expect(
      screen.queryByRole('button', { name: /Relationships of sam/ }),
    ).not.toBeInTheDocument();

    (await toggle('john')).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(screen.queryByText('climbing partner')).not.toBeInTheDocument(),
    );
  });

  it('filters, and can clear that', async () => {
    await render(catalogApiMock({ entities: ENTITIES }), ALL);
    await userEvent.click(
      await screen.findByRole('button', { name: /Relationship to you/ }),
    );
    await userEvent.click(await screen.findByRole('option', { name: 'Other' }));
    await userEvent.keyboard('{Escape}');
    expect(
      await screen.findByText('No relationships match these filters.'),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'Clear filters' }),
    );
    expect(await screen.findByText('climbing partner')).toBeInTheDocument();
  });

  it('remembers the filters, and who is expanded', async () => {
    const catalog = catalogApiMock({ entities: ENTITIES });
    const first = await render(catalog);
    await userEvent.click(await toggle('john'));
    await userEvent.click(
      screen.getByRole('button', { name: /Relationship to you/ }),
    );
    await userEvent.click(
      await screen.findByRole('option', { name: 'Friend' }),
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByText('Parent, Colleague')).not.toBeInTheDocument(),
    );
    first.unmount();

    const second = await render(catalog);
    expect(await screen.findByText('climbing partner')).toBeInTheDocument();
    expect(screen.queryByText('Parent, Colleague')).not.toBeInTheDocument();
    second.unmount();

    // A link goes first.
    await render(catalog, '?toUser=colleague');
    expect(await screen.findByLabelText('jane Example')).toBeInTheDocument();
    expect(screen.queryByText('climbing partner')).not.toBeInTheDocument();
  });

  it('has one option for the whole family', async () => {
    await render(catalogApiMock({ entities: ENTITIES }), ALL);
    await userEvent.click(
      await screen.findByRole('button', { name: /Relationship types/ }),
    );
    expect(
      (await screen.findAllByRole('option')).map(o => o.textContent),
    ).toEqual([
      'Family',
      'Friend',
      'Colleague',
      'Service provider',
      'Client',
      'Other',
    ]);
    await userEvent.click(screen.getByRole('option', { name: 'Family' }));
    await userEvent.keyboard('{Escape}');
    expect(await screen.findByText('Parent')).toBeInTheDocument();
    expect(screen.getByText('Spouse')).toBeInTheDocument();
    expect(screen.queryByText('climbing partner')).not.toBeInTheDocument();
  });

  it('has the filters of the URL, except those that are wrong', async () => {
    await render(
      catalogApiMock({ entities: ENTITIES }),
      '?toUser=friend,nemesis&expanded=user:people/john,x',
    );
    expect(await screen.findByText('climbing partner')).toBeInTheDocument();
    expect(screen.queryByText('Parent, Colleague')).not.toBeInTheDocument();
  });

  it('says so if there are none', async () => {
    await render(catalogApiMock({ entities: [ENTITIES[0]] }));
    expect(
      await screen.findByText(/no relationships of yours/),
    ).toBeInTheDocument();
  });

  it('says so if the catalog fails', async () => {
    await render({
      getEntities: async () => {
        throw new Error('Offline');
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Offline');
  });
});
