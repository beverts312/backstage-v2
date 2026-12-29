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
import { contactsApiRef } from '../api';
import { ContactsPage } from './ContactsPage';
import { EditContactButton } from './EditContactButton';

const contact = (name: string, displayName: string, details = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { namespace: 'contacts', name, etag: '1' },
  spec: { profile: { displayName }, memberOf: [], details },
});
const JANE = contact('jane', 'Jane Example', { location: 'Springfield' });
const SAM = contact('sam', 'Sam Sample', { title: 'Baker' });
const FIELDS = {
  displayName: 'Jane Example',
  details: { location: 'Springfield', phones: [], usernames: ['jane'] },
  profiles: [{ title: 'GitHub', url: 'https://github.com/jane' }],
  relationships: [{ type: 'friend', target: 'user:contacts/sam' }],
};

const contactsApi = {
  getContact: jest.fn(),
  createContact: jest.fn(),
  updateContact: jest.fn(),
  deleteContact: jest.fn(),
};
const catalogApi = { getEntities: jest.fn(), getEntityByRef: jest.fn() };
const refresh = jest.fn();

beforeEach(() => {
  jest.resetAllMocks();
  catalogApi.getEntities.mockResolvedValue({ items: [SAM, JANE] });
  contactsApi.getContact.mockResolvedValue({
    name: 'jane',
    version: 'v1',
    url: 'https://git.example/jane.yaml',
    fields: FIELDS,
  });
  const change = { entityRef: 'x', commitUrl: 'https://git.example/commit/1' };
  contactsApi.createContact.mockResolvedValue(change);
  contactsApi.updateContact.mockResolvedValue(change);
  contactsApi.deleteContact.mockResolvedValue(change);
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
          [contactsApiRef, contactsApi as any],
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
  const message = 'Someone else changed this contact in the meantime';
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

describe('ContactsPage', () => {
  it('lists contacts by name, and finds them', async () => {
    await render(<ContactsPage />, AuthorizeResult.DENY);
    const names = () =>
      within(screen.getByRole('list', { name: 'Contacts' }))
        .queryAllByRole('link')
        .map(link => link.textContent);
    await waitFor(() =>
      expect(names()).toEqual(['Jane Example', 'Sam Sample']),
    );
    expect(screen.queryByRole('button', { name: 'Add contact' })).toBeNull();
    await userEvent.type(screen.getByRole('searchbox'), 'baker');
    expect(names()).toEqual(['Sam Sample']);
  });

  it('adds a contact, after what is wrong is put right', async () => {
    catalogApi.getEntityByRef
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue(contact('zoe-sample', 'Zoë Sample'));
    await render(<ContactsPage />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Add contact' }),
    );
    await click('Add');
    expect(textbox(/^Name(?! in)/)).toHaveFocus();
    expect(textbox(/^Name(?! in)/)).toHaveAccessibleDescription(
      /Must not be empty/,
    );
    expect(contactsApi.createContact).not.toHaveBeenCalled();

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
    expect(contactsApi.createContact).toHaveBeenCalledWith('zoe-sample', {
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

describe('EditContactButton', () => {
  const open = async () => {
    await render(
      <AsyncEntityProvider entity={JANE} loading={false} refresh={refresh}>
        <EditContactButton />
      </AsyncEntityProvider>,
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit contact' }),
    );
    await screen.findByRole('textbox', { name: 'Location' });
  };

  it('is only for those who may change contacts', async () => {
    await render(
      <AsyncEntityProvider entity={JANE} loading={false}>
        <EditContactButton />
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
    expect(contactsApi.updateContact).toHaveBeenCalledWith('jane', 'v1', {
      ...FIELDS,
      details: { ...FIELDS.details, location: 'Shelbyville' },
      profiles: [],
    });
    expect(refresh).not.toHaveBeenCalled();
    await waitFor(() => expect(refresh).toHaveBeenCalled(), { timeout: 4000 });
    expect(screen.queryByRole('dialog')).toBeNull();
  }, 30000);

  it('keeps what was typed after a conflict, until told to load again', async () => {
    contactsApi.updateContact.mockRejectedValue(await conflict());
    await open();
    await userEvent.type(textbox('Location'), ' West');
    await click('Save');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Someone else changed this contact in the meantime',
    );
    expect(textbox('Location')).toHaveValue('Springfield West');
    contactsApi.getContact.mockResolvedValue({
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
    expect(contactsApi.deleteContact).not.toHaveBeenCalled();
    await click('Delete');
    expect(contactsApi.deleteContact).toHaveBeenCalledWith('jane', 'v1');
  });
});
