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
  getMaxDepth,
  getRelationshipSource,
  RelationshipFilters,
} from '../relationshipGraph';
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
      'stops at a depth',
      { depth: 1 },
      ['alice jane Parent, Colleague', 'alice john Friend', 'jane john Spouse'],
    ],
    [
      'combines all of them',
      { types: ['colleague', 'spouse'], toUser: ['colleague'], depth: 2 },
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
    expect(getMaxDepth(source)).toBe(2);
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
  it('links to those in the catalog', async () => {
    await render(catalogApiMock({ entities: ENTITIES }));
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
    await render(catalogApiMock({ entities: ENTITIES }));
    const graph = await screen.findByRole('group', {
      name: 'Relationship graph',
    });
    // One for each pair, of whom only Jane and John are spouses.
    expect(graph.querySelectorAll('path[marker-end]')).toHaveLength(5);
    expect(graph.querySelectorAll('path[marker-start]')).toHaveLength(1);
  });

  it('filters, and can clear that', async () => {
    await render(catalogApiMock({ entities: ENTITIES }));
    await userEvent.click(await screen.findByRole('button', { name: /Depth/ }));
    await userEvent.click(
      await screen.findByRole('option', { name: '1: whom you know' }),
    );
    await waitFor(() =>
      expect(screen.queryByText('climbing partner')).not.toBeInTheDocument(),
    );
    expect(screen.getByLabelText('john Example')).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: /Relationship to you/ }),
    );
    await userEvent.click(await screen.findByRole('option', { name: 'Child' }));
    await userEvent.keyboard('{Escape}');
    expect(
      await screen.findByText('No relationships match these filters.'),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'Clear filters' }),
    );
    expect(await screen.findByText('climbing partner')).toBeInTheDocument();
  });

  it('has the filters of the URL, except those that are wrong', async () => {
    await render(
      catalogApiMock({ entities: ENTITIES }),
      '?toUser=friend,nemesis&depth=x',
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
