import { Entity } from '@backstage/catalog-model';
import { identityApiRef } from '@backstage/frontend-plugin-api';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { screen } from '@testing-library/react';
import { getRelationshipGraph } from '../relationshipGraph';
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

const render = (catalog: Partial<typeof catalogApiRef.T>) =>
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
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );

describe('getRelationshipGraph', () => {
  it('has each pair once, with what the further one is to the nearer', async () => {
    const { nodes, edges } = await getRelationshipGraph(
      'User:default/Alice',
      catalogApiMock({ entities: ENTITIES }),
    );
    expect(nodes.map(({ id }) => id)).toEqual([
      ALICE,
      'user:people/jane',
      'user:people/john',
      'user:people/gone',
      'user:people/sam',
    ]);
    expect(nodes.filter(node => node.isSelf)).toEqual([nodes[0]]);
    expect(nodes.filter(node => !node.isInCatalog)).toEqual([nodes[3]]);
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
    expect(
      await getRelationshipGraph(
        'user:default/guest',
        catalogApiMock({ entities: ENTITIES }),
      ),
    ).toEqual({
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
});

describe('RelationshipsTab', () => {
  const prototype = window.SVGElement.prototype as any;
  beforeAll(() => {
    // jsdom has no layout.
    prototype.getBBox = () => ({ x: 0, y: 0, width: 200, height: 40 });
  });
  afterAll(() => {
    delete prototype.getBBox;
  });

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
