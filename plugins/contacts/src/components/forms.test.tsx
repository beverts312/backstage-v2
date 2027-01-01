import { Entity } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { identityApiRef } from '@backstage/frontend-plugin-api';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  AsyncEntityProvider,
  catalogApiRef,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactElement } from 'react';
import { Route, Routes } from 'react-router-dom';
import { SWRConfig } from 'swr';
import { peopleApiRef } from '../api';
import { PeopleTab } from './PeopleTab';
import { EditPersonButton } from './EditPersonButton';
import { RelationshipsCard } from './RelationshipsCard';

const person = (name: string, displayName: string, details = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { namespace: 'people', name, etag: '1' },
  spec: { profile: { displayName }, memberOf: [], details },
});
const JANE = person('jane', 'Jane Example', { location: 'Springfield' });
const SAM = person('sam', 'Sam Sample', { title: 'Baker' });
const ALICE: Entity = {
  ...person('alice', 'Alice Owner'),
  metadata: { namespace: 'default', name: 'alice' },
};
const FIELDS = {
  displayName: 'Jane Example',
  details: { location: 'Springfield', phones: [], usernames: ['jane'] },
  profiles: [{ title: 'GitHub', url: 'https://github.com/jane' }],
  companies: [],
  relationships: [{ type: 'friend', target: 'user:people/sam' }],
};

const peopleApi = {
  getPerson: jest.fn(),
  createPerson: jest.fn(),
  updatePerson: jest.fn(),
  deletePerson: jest.fn(),
  mergePeople: jest.fn(),
  addRelationships: jest.fn(),
};
const catalogApi = {
  getEntities: jest.fn(),
  getEntityByRef: jest.fn(),
  getEntitiesByRefs: jest.fn(),
};
const refresh = jest.fn();

beforeEach(() => {
  localStorage.clear();
  jest.resetAllMocks();
  catalogApi.getEntities.mockResolvedValue({ items: [SAM, JANE] });
  peopleApi.getPerson.mockResolvedValue({
    name: 'jane',
    version: 'v1',
    url: 'https://git.example/jane.yaml',
    fields: FIELDS,
  });
  const change = { entityRef: 'x', isChanged: true };
  peopleApi.createPerson.mockResolvedValue(change);
  peopleApi.updatePerson.mockResolvedValue(change);
  peopleApi.deletePerson.mockResolvedValue(change);
  peopleApi.mergePeople.mockResolvedValue(change);
  peopleApi.addRelationships.mockResolvedValue(change);
});

const render = (
  element: ReactElement,
  result: AuthorizeResult = AuthorizeResult.ALLOW,
) =>
  renderInTestApp(
    <SWRConfig value={{ provider: () => new Map() }}>
      <TestApiProvider
        apis={[
          [catalogApiRef, catalogApi as any],
          [peopleApiRef, peopleApi as any],
          [
            identityApiRef,
            {
              getBackstageIdentity: async () => ({
                userEntityRef: 'user:default/alice',
              }),
            } as any,
          ],
          [permissionApiRef, { authorize: async () => ({ result } as any) }],
        ]}
      >
        {element}
      </TestApiProvider>
    </SWRConfig>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );

const click = (name: string | RegExp) =>
  userEvent.click(screen.getByRole('button', { name }));
const textbox = (name: string | RegExp) =>
  screen.getByRole('textbox', { name });

async function conflict() {
  const message = 'Someone else changed this person in the meantime';
  return ResponseError.fromResponse({
    status: 409,
    statusText: 'Conflict',
    headers: new Headers({ 'content-type': 'application/json' }),
    text: async () =>
      JSON.stringify({
        error: { name: 'ConflictError', message },
        response: { statusCode: 409 },
      }),
  } as any);
}

describe('PeopleTab', () => {
  it('lists people by name, and finds them', async () => {
    await render(<PeopleTab />, AuthorizeResult.DENY);
    const names = () =>
      within(screen.getByRole('list', { name: 'People' }))
        .queryAllByRole('link')
        .map(link => link.textContent);
    await waitFor(() =>
      expect(names()).toEqual(['Jane Example', 'Sam Sample']),
    );
    expect(screen.queryByRole('button', { name: 'Add person' })).toBeNull();
    await userEvent.type(screen.getByRole('searchbox'), 'baker');
    expect(names()).toEqual(['Sam Sample']);
  });

  it('filters by what people are to the user', async () => {
    // Alice is the child of Jane, so Jane is her parent.
    const targetRef = 'user:default/alice';
    const jane = { ...JANE, relations: [{ type: 'personChild', targetRef }] };
    const sam = { ...SAM, relations: [{ type: 'personFriend', targetRef }] };
    const kim = person('kim', 'Kim Example');
    catalogApi.getEntities.mockResolvedValue({ items: [sam, jane, kim] });
    await render(<PeopleTab />, AuthorizeResult.DENY);
    const list = await screen.findByRole('list', { name: 'People' });
    // The rest of the page is hidden while the options are open.
    const names = () =>
      within(list)
        .queryAllByRole('link', { hidden: true })
        .map(link => link.textContent);
    expect(names()).toHaveLength(3);

    await userEvent.click(
      screen.getByRole('button', { name: /Relationship to you/ }),
    );
    await userEvent.click(
      await screen.findByRole('option', { name: 'Family' }),
    );
    expect(names()).toEqual(['Jane Example']);
    await userEvent.click(screen.getByRole('option', { name: 'Friend' }));
    expect(names()).toEqual(['Jane Example', 'Sam Sample']);

    await userEvent.click(screen.getByRole('option', { name: 'Family' }));
    await userEvent.click(screen.getByRole('option', { name: 'Not set' }));
    expect(names()).toEqual(['Kim Example', 'Sam Sample']);
    await userEvent.click(screen.getByRole('option', { name: 'Friend' }));
    expect(names()).toEqual(['Kim Example']);
  });

  it('finds those who are not even connected through others', async () => {
    const related = (who: Entity, type: string, targetRef: string) => ({
      ...who,
      relations: [{ type, targetRef }],
    });
    // Alice knows Jane, who knows Sam. Kim and Tim only know each other.
    catalogApi.getEntities.mockResolvedValue({
      items: [
        related(JANE, 'personFriend', 'user:default/alice'),
        related(SAM, 'personFriend', 'user:people/jane'),
        related(person('kim', 'Kim'), 'personFriend', 'user:people/tim'),
        person('tim', 'Tim'),
      ],
    });
    await render(<PeopleTab />, AuthorizeResult.DENY);
    const list = await screen.findByRole('list', { name: 'People' });
    const names = () =>
      within(list)
        .queryAllByRole('link', { hidden: true })
        .map(link => link.textContent);
    await userEvent.click(
      screen.getByRole('button', { name: /Relationship to you/ }),
    );
    await userEvent.click(await screen.findByRole('option', { name: 'None' }));
    expect(names()).toEqual(['Kim', 'Tim']);
    await userEvent.click(screen.getByRole('option', { name: 'Not set' }));
    expect(names()).toEqual(['Kim', 'Sam Sample', 'Tim']);
  });

  it('adds a relationship to several people', async () => {
    const relations = [
      { type: 'personParent', targetRef: 'user:default/alice' },
    ];
    catalogApi.getEntities.mockResolvedValue({ items: [SAM, JANE, ALICE] });
    catalogApi.getEntitiesByRefs.mockResolvedValue({
      items: [
        { ...JANE, relations },
        { ...SAM, relations },
      ],
    });
    await render(<PeopleTab />);
    await userEvent.click(
      await screen.findByRole('link', { name: 'Jane Example' }),
    );
    const add = () => screen.getByRole('button', { name: 'Add relationships' });
    // Those who are selected stay so when the search hides them.
    await userEvent.type(screen.getByLabelText('Search people'), 'sam');
    expect(
      screen.getByText('1 selected, 1 of them not shown'),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'Select all shown (1)' }),
    );
    await userEvent.click(add());

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText('Jane Example, Sam Sample'),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole('button', { name: /What each of them is/ }),
    );
    await userEvent.click(await screen.findByRole('option', { name: 'Child' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled(),
    );
    await click('Add');
    // They are the children of Alice, so she is their parent.
    expect(peopleApi.addRelationships).toHaveBeenCalledWith(['jane', 'sam'], {
      type: 'parent',
      target: 'user:default/alice',
    });
    await waitFor(
      () => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      { timeout: 4000 },
    );
    expect(screen.getByText('0 selected')).toBeInTheDocument();
    expect(add()).toBeDisabled();
  });

  it('adds service providers with what they do', async () => {
    catalogApi.getEntities.mockResolvedValue({ items: [SAM, JANE, ALICE] });
    catalogApi.getEntitiesByRefs.mockResolvedValue({ items: [SAM] });
    await render(<PeopleTab />);
    await userEvent.click(
      await screen.findByRole('link', { name: 'Sam Sample' }),
    );
    await click('Add relationships');
    const choose = async (name: string) => {
      await userEvent.click(
        await screen.findByRole('button', { name: /What they are/ }),
      );
      await userEvent.click(await screen.findByRole('option', { name }));
    };
    await screen.findByRole('dialog');
    expect(screen.queryByRole('textbox', { name: /do/ })).toBeNull();
    await choose('Service provider');
    await userEvent.type(textbox(/^What they do/), ' Tattoo artist ');
    await choose('Client');
    expect(textbox(/^What the service provider does/)).toHaveValue(
      ' Tattoo artist ',
    );
    await choose('Service provider');
    await click('Add');
    expect(peopleApi.addRelationships).toHaveBeenCalledWith(['sam'], {
      type: 'client',
      target: 'user:default/alice',
      service: 'Tattoo artist',
    });
  }, 30000);

  it('selects with a click, and opens the page with a double click', async () => {
    const links = [
      { type: 'social', title: 'Code', url: 'https://github.com/jane' },
      { type: 'social', url: 'https://www.linkedin.com/in/jane' },
      { type: 'social', url: 'https://gitlab.com/jane' },
    ];
    const jane = { ...JANE, metadata: { ...JANE.metadata, links } };
    catalogApi.getEntities.mockResolvedValue({ items: [SAM, jane] });
    await render(
      <Routes>
        <Route path="/" element={<PeopleTab />} />
        <Route path="/catalog/*" element={<p>The page of someone</p>} />
      </Routes>,
    );
    const janeLink = await screen.findByRole('link', { name: 'Jane Example' });
    const expectSelected = (count: number) =>
      expect(screen.getByText(`${count} selected`)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
    const button = (name: string) => screen.getByRole('button', { name });
    expect(button('Merge')).toBeDisabled();
    expect(button('Add relationships')).toBeDisabled();

    await userEvent.click(screen.getByText('Springfield'));
    expectSelected(1);
    expect(janeLink).toHaveAttribute('aria-description', 'Selected');
    expect(button('Merge')).toBeDisabled();
    expect(button('Add relationships')).toBeEnabled();
    await userEvent.click(screen.getByRole('link', { name: 'Sam Sample' }));
    expectSelected(2);
    expect(button('Merge')).toBeEnabled();
    await userEvent.click(janeLink);
    expectSelected(1);
    expect(janeLink).not.toHaveAttribute('aria-description');

    // The links to other sites don't select.
    const github = screen.getByRole('link', { name: 'GitHub of Jane Example' });
    expect(github).toHaveAttribute('href', 'https://github.com/jane');
    await userEvent.click(github);
    expectSelected(1);
    expect(
      screen.getByRole('link', { name: 'LinkedIn of Jane Example' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: / of / })).toHaveLength(2);

    await userEvent.dblClick(screen.getByText('Springfield'));
    expect(screen.getByText('The page of someone')).toBeInTheDocument();
  });

  it('selects, and opens a page, with the keyboard', async () => {
    await render(
      <Routes>
        <Route path="/" element={<PeopleTab />} />
        <Route path="/catalog/*" element={<p>The page of someone</p>} />
      </Routes>,
    );
    (await screen.findByRole('link', { name: 'Jane Example' })).focus();
    await userEvent.keyboard(' ');
    expect(screen.getByText('1 selected')).toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByText('The page of someone')).toBeInTheDocument();
  });

  it('adds a person, after what is wrong is put right', async () => {
    catalogApi.getEntityByRef
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue(person('zoe-sample', 'Zoë Sample'));
    await render(<PeopleTab />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Add person' }),
    );
    await click('Add');
    expect(textbox(/^Name(?! in)/)).toHaveFocus();
    expect(textbox(/^Name(?! in)/)).toHaveAccessibleDescription(
      /Must not be empty/,
    );
    expect(peopleApi.createPerson).not.toHaveBeenCalled();

    await userEvent.type(textbox(/^Name(?! in)/), 'Zoë Sample');
    expect(textbox(/Name in the catalog/)).toHaveValue('zoe-sample');
    await userEvent.type(textbox('Birthday'), '02-30');
    await click('Add');
    expect(textbox('Birthday')).toHaveFocus();
    await userEvent.clear(textbox('Birthday'));
    await userEvent.type(textbox('Birthday'), '02-28');
    await click('Add phone number');
    await userEvent.type(textbox('Number'), '555-0123');
    await click('Add');
    expect(peopleApi.createPerson).toHaveBeenCalledWith('zoe-sample', {
      displayName: 'Zoë Sample',
      details: {
        birthday: '02-28',
        phones: [{ number: '555-0123' }],
        usernames: [],
      },
      profiles: [],
      companies: [],
      relationships: [],
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Saved');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), {
      timeout: 4000,
    });
  }, 30000);
});

describe('Merge', () => {
  const JANIE = person('janie', 'Jane Example');
  const EMPTY_FIELDS = {
    displayName: 'Jane Example',
    details: { phones: [], usernames: [] },
    profiles: [],
    companies: [],
    relationships: [],
  };

  const select = async (...names: string[]) => {
    for (const name of names) {
      const [first, second] = await screen.findAllByRole('link', {
        name,
      });
      await userEvent.click(first);
      if (second) {
        await userEvent.click(second);
      }
    }
    await click('Merge');
  };

  it('merges two who were selected, with what was chosen', async () => {
    catalogApi.getEntities.mockImplementation(async ({ filter }: any) => ({
      items: 'spec.relatedTo' in filter ? [] : [SAM, JANE, JANIE],
    }));
    peopleApi.getPerson.mockImplementation(async (name: string) => ({
      name,
      version: `v-${name}`,
      url: '',
      fields:
        name === 'jane'
          ? FIELDS
          : {
              ...EMPTY_FIELDS,
              details: {
                location: 'Shelbyville',
                phones: [{ number: '555-0123' }],
                usernames: [],
              },
            },
    }));
    // Janie is gone before the catalog has the new Jane.
    const jane = { ...JANE, metadata: { ...JANE.metadata, etag: '2' } };
    const found: Record<string, (Entity | undefined)[]> = {
      'user:people/janie': [JANIE, undefined],
      'user:people/jane': [JANE, JANE, jane],
    };
    catalogApi.getEntityByRef.mockImplementation(async (ref: string) =>
      found[ref].length > 1 ? found[ref].shift() : found[ref][0],
    );
    await render(<PeopleTab />);
    await select('Jane Example');
    await userEvent.click(
      await screen.findByRole('radio', { name: 'Shelbyville' }),
    );
    await click('Merge');
    expect(peopleApi.mergePeople).toHaveBeenCalledWith(
      'jane',
      'v-jane',
      { name: 'janie', version: 'v-janie' },
      {
        ...FIELDS,
        details: {
          ...FIELDS.details,
          location: 'Shelbyville',
          phones: [{ number: '555-0123' }],
        },
      },
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), {
      timeout: 6000,
    });
    expect(found['user:people/jane']).toEqual([jane]);
  }, 30000);

  it('says what else names the one who goes, and lets them swap', async () => {
    const holiday = { ...SAM, kind: 'Asset', metadata: { name: 'holiday' } };
    catalogApi.getEntities.mockImplementation(async ({ filter }: any) => {
      const related = filter['spec.relatedTo'];
      if (!related) {
        return { items: [JANE, JANIE] };
      }
      return { items: related === 'user:people/janie' ? [holiday] : [] };
    });
    peopleApi.getPerson.mockImplementation(async (name: string) => ({
      name,
      version: 'v1',
      url: '',
      fields: EMPTY_FIELDS,
    }));
    await render(<PeopleTab />);
    await select('Jane Example');
    expect(
      await screen.findByText(/^These are related to janie/),
    ).toBeInTheDocument();
    await click('Keep the other one instead');
    expect(await screen.findByText(/jane is deleted/)).toBeInTheDocument();
    expect(screen.queryByText(/^These are related to/)).toBeNull();
  }, 30000);

  it('goes on with the next two if more were selected', async () => {
    let items = [SAM, JANE, JANIE];
    catalogApi.getEntities.mockImplementation(async ({ filter }: any) => ({
      items: 'spec.relatedTo' in filter ? [] : items,
    }));
    peopleApi.getPerson.mockImplementation(async (name: string) => ({
      name,
      version: 'v1',
      url: '',
      fields: EMPTY_FIELDS,
    }));
    peopleApi.mergePeople.mockImplementation(async () => {
      items = [SAM, JANE];
      return { entityRef: 'x', isChanged: true };
    });
    catalogApi.getEntityByRef.mockImplementation(async (ref: string) =>
      items.find(({ metadata }) => ref === `user:people/${metadata.name}`),
    );
    await render(<PeopleTab />);
    await select('Jane Example', 'Sam Sample');
    expect(await screen.findByText(/You selected 3 people/)).toBeVisible();
    expect(await screen.findByText(/janie is deleted/)).toBeVisible();
    await click('Merge');
    expect(
      await screen.findByText(/sam is deleted/, undefined, { timeout: 6000 }),
    ).toBeVisible();
    expect(peopleApi.mergePeople).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/You selected/)).toBeNull();
    await click('Cancel');
    expect(await screen.findByText('2 selected')).toBeInTheDocument();
  }, 30000);
});

describe('EditPersonButton', () => {
  const open = async () => {
    await render(
      <AsyncEntityProvider entity={JANE} loading={false} refresh={refresh}>
        <EditPersonButton />
      </AsyncEntityProvider>,
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit person' }),
    );
    await screen.findByRole('textbox', { name: 'Location' });
  };

  it('is only for those who may change people', async () => {
    await render(
      <AsyncEntityProvider entity={JANE} loading={false}>
        <EditPersonButton />
        <p>Page</p>
      </AsyncEntityProvider>,
      AuthorizeResult.DENY,
    );
    expect(await screen.findByText('Page')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('saves with the version it had, and waits for the catalog', async () => {
    catalogApi.getEntityByRef.mockResolvedValueOnce(JANE).mockResolvedValue({
      ...JANE,
      metadata: { ...JANE.metadata, etag: '2' },
    });
    await open();
    await userEvent.clear(textbox('Location'));
    await userEvent.type(textbox('Location'), 'Shelbyville');
    await click('Remove social profile 1');
    await click('Save');
    expect(peopleApi.updatePerson).toHaveBeenCalledWith('jane', 'v1', {
      ...FIELDS,
      details: { ...FIELDS.details, location: 'Shelbyville' },
      profiles: [],
    });
    expect(refresh).not.toHaveBeenCalled();
    await waitFor(() => expect(refresh).toHaveBeenCalled(), { timeout: 4000 });
    expect(screen.queryByRole('dialog')).toBeNull();
  }, 30000);

  it('adds a relationship with the user, unless there is one', async () => {
    catalogApi.getEntities.mockResolvedValue({ items: [ALICE, SAM, JANE] });
    await open();
    await click('Add relationship');
    await click('Add relationship');
    await click('Save');
    // The second new one has nobody yet.
    expect(
      await screen.findAllByText('Choose someone from the list'),
    ).toHaveLength(1);
    // Closes its list, which opened with the focus.
    await userEvent.keyboard('{Escape}');
    await click('Remove relationship 3');
    await click('Save');
    expect(peopleApi.updatePerson).toHaveBeenCalledWith('jane', 'v1', {
      ...FIELDS,
      relationships: [
        ...FIELDS.relationships,
        { type: 'friend', target: 'user:default/alice' },
      ],
    });
  }, 30000);

  it('has when a relationship started, and ended for a spouse', async () => {
    peopleApi.getPerson.mockResolvedValue({
      name: 'jane',
      version: 'v1',
      url: 'https://git.example/jane.yaml',
      fields: {
        ...FIELDS,
        relationships: [
          { type: 'friend', target: 'user:people/sam', start: '2001' },
          { type: 'spouse', target: 'user:people/tim', start: '2015-06' },
        ],
      },
    });
    await open();
    const starts = await screen.findAllByRole('textbox', { name: /^Start/ });
    expect(starts.map(input => (input as HTMLInputElement).value)).toEqual([
      '2001',
      '2015-06',
    ]);
    // Only the spouse has one.
    const end = textbox(/^End/);
    await userEvent.type(end, '2014');
    await click('Save');
    expect(end).toHaveAccessibleDescription('Must not be before the start');
    expect(peopleApi.updatePerson).not.toHaveBeenCalled();
    await userEvent.clear(end);
    await userEvent.type(end, '2019');
    await click('Save');
    await waitFor(() => expect(peopleApi.updatePerson).toHaveBeenCalled());
    expect(peopleApi.updatePerson.mock.calls[0][2].relationships).toEqual([
      { type: 'friend', target: 'user:people/sam', start: '2001' },
      {
        type: 'spouse',
        target: 'user:people/tim',
        start: '2015-06',
        end: '2019',
      },
    ]);
  });

  it('has how friends met, and through whom', async () => {
    const tim = person('tim', 'Tim Example');
    catalogApi.getEntities.mockResolvedValue({ items: [JANE, SAM, tim] });
    await open();
    await userEvent.click(
      await screen.findByRole('button', { name: /How they met/ }),
    );
    await userEvent.click(
      await screen.findByRole('option', { name: 'Through a friend' }),
    );
    const through = await screen.findByRole('combobox', {
      name: /Met through/,
    });
    await userEvent.type(through, 'Example');
    // Neither Jane, who it is about, nor Sam, whom she met.
    expect(
      (await screen.findAllByRole('option')).map(o => o.textContent),
    ).toEqual(['Tim Example']);
    await userEvent.click(screen.getByRole('option', { name: 'Tim Example' }));
    await click('Save');
    await waitFor(() => expect(peopleApi.updatePerson).toHaveBeenCalled());
    expect(peopleApi.updatePerson.mock.calls[0][2].relationships).toEqual([
      {
        ...FIELDS.relationships[0],
        met: 'friend',
        metThrough: 'user:people/tim',
      },
    ]);
  }, 30000);

  it('has what a service provider does', async () => {
    await open();
    await userEvent.click(
      (
        await screen.findAllByRole('button', { name: /Relationship$/ })
      )[0],
    );
    await userEvent.click(
      await screen.findByRole('option', { name: 'Service provider' }),
    );
    await userEvent.type(textbox(/^What they do/), 'Plumber');
    await click('Save');
    await waitFor(() => expect(peopleApi.updatePerson).toHaveBeenCalled());
    expect(peopleApi.updatePerson.mock.calls[0][2].relationships).toEqual([
      {
        type: 'service-provider',
        target: 'user:people/sam',
        service: 'Plumber',
      },
    ]);
  }, 30000);

  it('adds a relationship with nobody if the user is not in the catalog', async () => {
    await open();
    await click('Add relationship');
    await click('Save');
    expect(
      await screen.findByText('Choose someone from the list'),
    ).toBeInTheDocument();
    expect(peopleApi.updatePerson).not.toHaveBeenCalled();
  }, 30000);

  it('keeps what was typed after a conflict, until told to load again', async () => {
    peopleApi.updatePerson.mockRejectedValue(await conflict());
    await open();
    await userEvent.type(textbox('Location'), ' West');
    await click('Save');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Someone else changed this person in the meantime',
    );
    expect(textbox('Location')).toHaveValue('Springfield West');
    peopleApi.getPerson.mockResolvedValue({
      version: 'v2',
      url: 'https://git.example/jane.yaml',
      fields: {
        ...FIELDS,
        details: { ...FIELDS.details, location: 'Ogdenville' },
      },
    });
    await click(/load again/);
    await waitFor(() => expect(textbox('Location')).toHaveValue('Ogdenville'));
    expect(screen.queryByRole('alert')).toBeNull();
  }, 30000);

  it('deletes after asking', async () => {
    catalogApi.getEntityByRef
      .mockResolvedValueOnce(JANE)
      .mockResolvedValue(undefined);
    await open();
    await click('Delete…');
    expect(screen.getByText(/^Delete Jane Example\?/)).toBeInTheDocument();
    expect(peopleApi.deletePerson).not.toHaveBeenCalled();
    await click('Delete');
    expect(peopleApi.deletePerson).toHaveBeenCalledWith('jane', 'v1');
  });
});

describe('RelationshipsCard', () => {
  const jane = {
    ...JANE,
    relations: [
      { type: 'personFriend', targetRef: 'user:people/sam' },
      { type: 'personParent', targetRef: 'user:people/mary' },
    ],
  };

  it('changes only the relationships, and says which are elsewhere', async () => {
    const mary = person('mary', 'Mary Example');
    catalogApi.getEntitiesByRefs.mockImplementation(async ({ entityRefs }) => ({
      items: entityRefs.map((ref: string) =>
        ref === 'user:people/sam' ? SAM : mary,
      ),
    }));
    catalogApi.getEntityByRef.mockResolvedValueOnce(jane).mockResolvedValue({
      ...jane,
      metadata: { ...jane.metadata, etag: '2' },
    });
    await render(
      <AsyncEntityProvider entity={jane} loading={false} refresh={refresh}>
        <RelationshipsCard />
      </AsyncEntityProvider>,
    );
    await screen.findByText('Parent');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit relationships' }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    const elsewhere = await dialog.findByRole('list', {
      name: "Only on the other person's page",
    });
    // Sam is in the form, as that one is in Jane's own file.
    expect(elsewhere).toHaveTextContent(/^Parent: Mary Example$/);
    expect(dialog.queryByRole('textbox', { name: 'Location' })).toBeNull();
    expect(dialog.queryByRole('button', { name: 'Delete…' })).toBeNull();

    await click('Remove relationship 1');
    await click('Save');
    await waitFor(() => expect(refresh).toHaveBeenCalled(), { timeout: 5000 });
    expect(peopleApi.updatePerson).toHaveBeenCalledWith(
      'jane',
      'v1',
      expect.objectContaining({
        displayName: 'Jane Example',
        details: expect.objectContaining({
          location: 'Springfield',
          usernames: ['jane'],
        }),
        profiles: FIELDS.profiles,
        companies: [],
        relationships: [],
      }),
    );
  });
});
