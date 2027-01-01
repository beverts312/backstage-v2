import { Entity } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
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
import { SWRConfig } from 'swr';
import { peopleApiRef } from '../api';
import { PeoplePage } from './PeoplePage';
import { EditPersonButton } from './EditPersonButton';

const person = (name: string, displayName: string, details = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { namespace: 'people', name, etag: '1' },
  spec: { profile: { displayName }, memberOf: [], details },
});
const JANE = person('jane', 'Jane Example', { location: 'Springfield' });
const SAM = person('sam', 'Sam Sample', { title: 'Baker' });
const FIELDS = {
  displayName: 'Jane Example',
  details: { location: 'Springfield', phones: [], usernames: ['jane'] },
  profiles: [{ title: 'GitHub', url: 'https://github.com/jane' }],
  relationships: [{ type: 'friend', target: 'user:people/sam' }],
};

const peopleApi = {
  getPerson: jest.fn(),
  createPerson: jest.fn(),
  updatePerson: jest.fn(),
  deletePerson: jest.fn(),
};
const catalogApi = { getEntities: jest.fn(), getEntityByRef: jest.fn() };
const refresh = jest.fn();

beforeEach(() => {
  jest.resetAllMocks();
  catalogApi.getEntities.mockResolvedValue({ items: [SAM, JANE] });
  peopleApi.getPerson.mockResolvedValue({
    name: 'jane',
    version: 'v1',
    url: 'https://git.example/jane.yaml',
    fields: FIELDS,
  });
  const change = { entityRef: 'x', commitUrl: 'https://git.example/commit/1' };
  peopleApi.createPerson.mockResolvedValue(change);
  peopleApi.updatePerson.mockResolvedValue(change);
  peopleApi.deletePerson.mockResolvedValue(change);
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

describe('PeoplePage', () => {
  it('lists people by name, and finds them', async () => {
    await render(<PeoplePage />, AuthorizeResult.DENY);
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

  it('adds a person, after what is wrong is put right', async () => {
    catalogApi.getEntityByRef
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue(person('zoe-sample', 'Zoë Sample'));
    await render(<PeoplePage />);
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
      relationships: [],
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Saved');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), {
      timeout: 4000,
    });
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
