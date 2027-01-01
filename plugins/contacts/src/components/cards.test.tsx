import { ComponentType } from 'react';
import { Entity } from '@backstage/catalog-model';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  catalogApiRef,
  EntityProvider,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { screen, waitFor, within } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { peopleApiRef } from '../api';
import { CompanyPeopleCard } from './CompanyPeopleCard';
import { DetailsCard } from './DetailsCard';
import { ProfilesCard } from './ProfilesCard';
import { RelationshipsCard } from './RelationshipsCard';

const user = (
  ref: string,
  options: {
    spec?: object;
    links?: object[];
    relations?: Record<string, string>;
  } = {},
) => {
  const [namespace, name] = ref.split('/');
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'User',
    metadata: { namespace, name, links: options.links },
    spec: {
      profile: { displayName: `${name} Example` },
      memberOf: [],
      ...options.spec,
    },
    relations: Object.entries(options.relations ?? {}).map(
      ([targetRef, type]) => ({ targetRef, type }),
    ),
  } as Entity;
};

async function render(
  Card: ComponentType,
  entity: Entity,
  catalog: Partial<typeof catalogApiRef.T> = catalogApiMock(),
  permission: object = {
    authorize: async () => ({ result: AuthorizeResult.ALLOW }),
  },
) {
  return renderInTestApp(
    <SWRConfig value={{ provider: () => new Map() }}>
      <TestApiProvider
        apis={[
          [catalogApiRef, catalog as any],
          [permissionApiRef, permission as any],
          [
            peopleApiRef,
            {
              getProfileSearchStatus: async () => ({ isAvailable: true }),
            } as any,
          ],
        ]}
      >
        <EntityProvider entity={entity}>
          <Card />
        </EntityProvider>
      </TestApiProvider>
    </SWRConfig>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );
}

/** What is beside a name. */
const field = (label: string) =>
  screen.getByText(label).closest('dt')!.nextElementSibling as HTMLElement;

describe('DetailsCard', () => {
  beforeEach(() =>
    jest.useFakeTimers({
      now: new Date(2026, 5, 1, 23, 30),
      doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'nextTick'],
    }),
  );
  afterEach(() => jest.useRealTimers());

  it('shows details, with numbers to call', async () => {
    const details = {
      birthday: '1990-06-14',
      location: 'Springfield',
      company: 'Example Corp',
      title: 'Engineer',
      phones: [
        { label: 'mobile', number: '+1 (303) 555-0123' },
        { number: '555-0199' },
      ],
    };
    await render(DetailsCard, user('people/jane', { spec: { details } }));
    expect(field('Birthday')).toHaveTextContent('June 14, 1990');
    expect(field('Birthday')).toHaveTextContent(
      '35 years old, turns 36 in 13 days',
    );
    expect(field('Location')).toHaveTextContent('Springfield');
    expect(field('Company')).toHaveTextContent('Example Corp');
    expect(field('Title')).toHaveTextContent('Engineer');
    expect(field('Phone')).toHaveTextContent('+1 (303) 555-0123 (mobile)');
    expect(
      screen.getByRole('link', { name: '+1 (303) 555-0123' }),
    ).toHaveAttribute('href', 'tel:+13035550123');
  });

  it.each([
    ['06-14', 'June 14Birthday in 13 days'],
    ['06-02', 'June 2Birthday tomorrow'],
    ['06-01', 'June 1Birthday today'],
    ['1990-06-01', 'June 1, 1990Turned 36 today'],
    ['02-29', 'February 29Birthday in 273 days'],
  ])('describes the birthday %s', async (birthday, text) => {
    await render(
      DetailsCard,
      user('people/jane', { spec: { details: { birthday } } }),
    );
    expect(field('Birthday')).toHaveTextContent(text);
    expect(screen.queryByText('Location')).not.toBeInTheDocument();
  });
});

describe('DetailsCard for people', () => {
  const profile = { displayName: 'Jane', email: 'jane@example.com' };
  const annotations = { 'backstage.io/edit-url': 'https://git.example/jane' };

  it('has their email address, and a button for those who may edit', async () => {
    const jane = user('people/jane', { spec: { profile } });
    jane.metadata.annotations = annotations;
    await render(DetailsCard, jane);
    expect(
      screen.getByRole('link', { name: 'jane@example.com' }),
    ).toHaveAttribute('href', 'mailto:jane@example.com');
    expect(
      await screen.findByRole('button', { name: 'Edit person' }),
    ).toBeInTheDocument();
  });

  it('has no way to edit for readers', async () => {
    const jane = user('people/jane', { spec: { profile } });
    jane.metadata.annotations = annotations;
    const authorize = jest.fn(async () => ({ result: AuthorizeResult.DENY }));
    await render(DetailsCard, jane, undefined, { authorize });
    await waitFor(() => expect(authorize).toHaveBeenCalled());
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('says so if there is nothing yet', async () => {
    await render(DetailsCard, user('people/jane'));
    expect(screen.getByText('None yet')).toBeInTheDocument();
  });

  it('leaves both to the user card of Backstage for others', async () => {
    const alice = user('default/alice', {
      spec: { profile, details: { location: 'Springfield' } },
    });
    alice.metadata.annotations = annotations;
    await render(DetailsCard, alice);
    expect(field('Location')).toHaveTextContent('Springfield');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('ProfilesCard', () => {
  it('shows social profiles apart from other links, and no scripts', async () => {
    await render(
      ProfilesCard,
      user('people/jane', {
        links: [
          { title: 'Blog', url: 'https://jane.example/' },
          { title: 'GitHub', url: 'https://github.com/jane', type: 'social' },
          { url: 'https://www.reddit.com/u/jane', type: 'social' },
          // eslint-disable-next-line no-script-url
          { title: 'Bad', url: 'javascript:alert(1)', type: 'social' },
        ],
      }),
    );
    const social = screen.getByRole('list', { name: 'Social profiles' });
    const links = within(social).getAllByRole('link');
    expect(links.map(link => link.getAttribute('href'))).toEqual([
      'https://github.com/jane',
      'https://www.reddit.com/u/jane',
    ]);
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer');
    expect(links[1]).toHaveTextContent('reddit.com/u/jane');
    expect(
      within(screen.getByRole('list', { name: 'Other links' })).getByRole(
        'link',
      ),
    ).toHaveTextContent('Blog');
  });
});

describe('companies', () => {
  const acme = {
    apiVersion: 'people.beverts312.io/v1alpha1',
    kind: 'Company',
    metadata: { namespace: 'default', name: 'acme' },
  } as Entity;
  const at = (ref: string, ...companies: object[]) =>
    user(ref, {
      spec: { companies },
      relations: { 'company:default/acme': 'personCompany' },
    });
  const jane = at(
    'people/jane',
    { company: 'acme', start: '2010', end: '2012' },
    { company: 'acme', start: '2015-06' },
    { company: 'labs' },
  );

  it('are in the details of a user, with when', async () => {
    await render(DetailsCard, jane);
    expect(field('Work history').textContent).toMatch(
      /acme · 2010 – 2012.*acme · Since June 2015.*labs$/,
    );
    expect(screen.getByRole('link', { name: 'labs' })).toHaveAttribute(
      'href',
      '/catalog/default/company/labs',
    );
  });

  it('have who is and was there', async () => {
    const kim = at('people/kim', { company: 'acme' });
    await render(
      CompanyPeopleCard,
      acme,
      catalogApiMock({ entities: [kim, jane, user('people/sam')] }),
    );
    await screen.findByText('Now');
    expect(field('Now')).toHaveTextContent(
      'jane ExampleSince June 2015kim Example',
    );
    expect(field('Before')).toHaveTextContent('jane Example2010 – 2012');
  });

  it('say so if there is nobody to see', async () => {
    await render(CompanyPeopleCard, acme);
    expect(
      await screen.findByText('Nobody that you may see'),
    ).toBeInTheDocument();
  });

  it('are on colleagues, whoever has them', async () => {
    const detail = { company: 'company:default/acme', type: 'coworker' };
    const colleagueOf = (ref: string, other: string, details: object[]) =>
      user(ref, {
        spec: {
          relationships: [
            { type: 'colleague', target: `user:${other}`, details },
          ],
        },
        relations: { [`user:${other}`]: 'personColleague' },
      });
    const tim = colleagueOf('people/tim', 'people/tom', [detail]);
    const tom = colleagueOf('people/tom', 'people/tim', [
      detail,
      { company: 'company:default/labs', type: 'sales', start: '2020' },
    ]);
    await render(
      RelationshipsCard,
      tim,
      catalogApiMock({ entities: [tim, tom] }),
    );
    await screen.findByText('Colleague');
    expect(field('Colleague').textContent).toBe(
      'tom Exampleacme · Coworkerlabs · Sales · Since 2020',
    );
  });
});

describe('RelationshipsCard', () => {
  it('has how friends met, with a link to whom they met through', async () => {
    const friend = (name: string, how: object) => ({
      type: 'friend',
      target: `user:people/${name}`,
      ...how,
    });
    const kim = user('people/kim', {
      spec: {
        relationships: [
          friend('tim', { met: 'friend', metThrough: 'user:people/tom' }),
          friend('tom', { met: 'high-school' }),
          friend('zoe', { met: 'friend', metThrough: 'user:people/gone' }),
        ],
      },
      relations: {
        'user:people/tim': 'personFriend',
        'user:people/tom': 'personFriend',
        'user:people/zoe': 'personFriend',
      },
    });
    const entities = [
      kim,
      ...['tim', 'tom', 'zoe'].map(n => user(`people/${n}`)),
    ];
    await render(RelationshipsCard, kim, catalogApiMock({ entities }));
    await screen.findByText('Friends');
    expect(field('Friends').textContent).toBe(
      'tim ExampleMet through tom Example' +
        'tom ExampleMet in high school' +
        'zoe ExampleMet through gone',
    );
    expect(
      screen.getAllByRole('link', { name: 'tom Example' })[0],
    ).toHaveAttribute('href', '/catalog/people/user/tom');
  });

  it('has what service providers do, from both sides', async () => {
    const service = 'Tattoo artist';
    const kim = user('people/kim', {
      spec: {
        relationships: [
          { type: 'service-provider', target: 'user:people/tim', service },
        ],
      },
      relations: { 'user:people/tim': 'personServiceProvider' },
    });
    const tim = user('people/tim', {
      relations: { 'user:people/kim': 'personClient' },
    });
    const both = catalogApiMock({ entities: [kim, tim] });
    const { unmount } = await render(RelationshipsCard, kim, both);
    await screen.findByText('Service provider');
    expect(field('Service provider').textContent).toBe(
      'tim ExampleTattoo artist',
    );
    unmount();
    await render(RelationshipsCard, tim, both);
    await screen.findByText('Client');
    expect(field('Client').textContent).toBe(
      'kim Exampletim Example is their Tattoo artist',
    );
  });

  const sam = {
    type: 'other',
    target: 'user:people/sam',
    label: 'climbing partner',
  };
  const jane = user('people/jane', {
    spec: { relationships: [sam] },
    relations: {
      'user:people/mary': 'personParent',
      'user:people/tim': 'personChild',
      'user:people/tom': 'personChild',
      'user:people/sam': 'personOther',
      'user:people/gone': 'personFriend',
      'user:default/alice': 'personColleague',
    },
  });
  const people = [
    jane,
    user('people/mary'),
    user('people/tim'),
    user('people/tom'),
    user('people/sam', {
      relations: { 'user:people/jane': 'personOther' },
    }),
    user('default/alice'),
  ];
  const catalog = catalogApiMock({ entities: people });

  it('links to the people a person is related to', async () => {
    await render(RelationshipsCard, jane, catalog);
    await screen.findByText('Parent');
    expect(screen.getByRole('link', { name: 'mary Example' })).toHaveAttribute(
      'href',
      '/catalog/people/user/mary',
    );
    expect(
      within(field('Children'))
        .getAllByRole('link')
        .map(link => link.textContent),
    ).toEqual(['tim Example', 'tom Example']);
    expect(field('Other')).toHaveTextContent('sam Exampleclimbing partner');
    expect(field('Friend')).toHaveTextContent('gone (not in the catalog)');
    expect(within(field('Friend')).queryByRole('link')).toBeNull();
  });

  it('says what an other means that is written on the other side', async () => {
    await render(RelationshipsCard, people[4], catalog);
    expect(
      await screen.findByText('sam Example is their climbing partner'),
    ).toBeInTheDocument();
    expect(field('Other')).toHaveTextContent('jane Example');
  });

  it('has since when, and those that are over apart', async () => {
    const kim = user('people/kim', {
      spec: {
        relationships: [
          {
            type: 'spouse',
            target: 'user:people/tim',
            start: '2001-02-03',
            end: '2010',
          },
          { type: 'spouse', target: 'user:people/tom' },
        ],
      },
      relations: {
        'user:people/tim': 'personSpouse',
        'user:people/tom': 'personSpouse',
      },
    });
    // Only the other one has it.
    const tom = user('people/tom', {
      spec: {
        relationships: [
          { type: 'spouse', target: 'user:people/kim', start: '2015-06' },
        ],
      },
      relations: { 'user:people/kim': 'personSpouse' },
    });
    await render(
      RelationshipsCard,
      kim,
      catalogApiMock({ entities: [kim, tom, user('people/tim')] }),
    );
    await screen.findByText('Spouse');
    expect(field('Spouse')).toHaveTextContent('tom ExampleSince June 2015');
    expect(field('Former spouse')).toHaveTextContent(
      'tim ExampleFebruary 3, 2001 – 2010',
    );
  });

  it('asks the catalog who knows someone that can sign in', async () => {
    const parent = user('people/kim', {
      relations: { 'user:default/alice': 'personParent' },
    });
    const getEntities = jest.fn(async () => ({ items: [jane, parent] }));
    await render(RelationshipsCard, user('default/alice'), { getEntities });
    // Alice is the parent of Kim, so Kim is her child.
    await screen.findByText('Child');
    expect(field('Child')).toHaveTextContent('kim Example');
    expect(field('Colleague')).toHaveTextContent('jane Example');
    expect(getEntities).toHaveBeenCalledWith({
      filter: expect.arrayContaining([
        {
          kind: 'user',
          'metadata.namespace': 'people',
          'relations.personParent': 'user:default/alice',
        },
      ]),
    });
  });

  it('shows no trace to someone who gets no people from the catalog', async () => {
    const getEntities = jest.fn(async () => ({ items: [] }));
    await render(RelationshipsCard, user('default/alice'), { getEntities });
    await waitFor(() => expect(getEntities).toHaveBeenCalled());
    expect(screen.queryByText('Relationships')).not.toBeInTheDocument();
  });

  it('is there for a person without any, with a button for editors', async () => {
    await render(RelationshipsCard, user('people/kim'), catalog);
    expect(await screen.findByText('None yet')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Edit relationships' }),
    ).toBeInTheDocument();
  });

  it('has no button for readers, or for those who can sign in', async () => {
    const authorize = jest.fn(async () => ({ result: AuthorizeResult.DENY }));
    const { unmount } = await render(
      RelationshipsCard,
      user('people/kim'),
      catalog,
      { authorize },
    );
    expect(await screen.findByText('None yet')).toBeInTheDocument();
    await waitFor(() => expect(authorize).toHaveBeenCalled());
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    unmount();

    const getEntities = jest.fn(async () => ({ items: [jane] }));
    await render(RelationshipsCard, user('default/alice'), { getEntities });
    expect(await screen.findByText('Colleague')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says so if the catalog fails', async () => {
    const getEntitiesByRefs = jest.fn(async () => {
      throw new Error('Offline');
    });
    await render(RelationshipsCard, jane, { getEntitiesByRefs });
    expect(await screen.findByRole('alert')).toHaveTextContent('Offline');
  });
});
