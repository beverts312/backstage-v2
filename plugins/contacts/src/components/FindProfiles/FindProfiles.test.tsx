import { Entity } from '@backstage/catalog-model';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  AsyncEntityProvider,
  catalogApiRef,
} from '@backstage/plugin-catalog-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { contactsApiRef } from '../../api';
import { FindProfiles } from './FindProfiles';

const JANE: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: {
    namespace: 'contacts',
    name: 'jane',
    etag: '1',
    links: [{ url: 'https://github.com/janeexample', type: 'social' }],
  },
  spec: {
    profile: { displayName: 'Jane Example', email: 'jane.e@example.com' },
    memberOf: [],
    details: { usernames: ['janeexample'] },
  },
};
const GITLAB = 'https://gitlab.com/janeexample';
const username = 'janeexample';
const RUNNING = {
  id: '1',
  state: 'running',
  startedAt: '2026-12-30T12:00:00Z',
  progress: { done: 3, total: 41 },
};
const DONE = {
  id: '1',
  state: 'done',
  startedAt: '2026-12-30T12:00:00Z',
  results: [
    {
      ...{ username, site: 'GitHub', status: 'found' },
      url: 'https://www.github.com/janeexample',
    },
    { username, site: 'GitLab', status: 'found', url: GITLAB },
    { username, site: 'YouTube', status: 'unknown', reason: 'blocked' },
    { username, site: 'Vimeo', status: 'not-found' },
  ],
};

const contactsApi = {
  getProfileSearchStatus: jest.fn(),
  getLatestProfileSearch: jest.fn(),
  startProfileSearch: jest.fn(),
  getProfileSearch: jest.fn(),
  cancelProfileSearch: jest.fn(),
  addFoundProfiles: jest.fn(),
};
const catalogApi = { getEntityByRef: jest.fn() };
const refresh = jest.fn();

beforeEach(() => {
  jest.resetAllMocks();
  contactsApi.getProfileSearchStatus.mockResolvedValue({ isAvailable: true });
  contactsApi.getLatestProfileSearch.mockResolvedValue(undefined);
});

const ALL = ['contacts.profiles.search', 'contacts.contact.write'];

const render = (allowed = ALL) =>
  renderInTestApp(
    <SWRConfig value={{ provider: () => new Map() }}>
      <TestApiProvider
        apis={[
          [catalogApiRef, catalogApi as any],
          [contactsApiRef, contactsApi as any],
          [
            permissionApiRef,
            {
              authorize: async ({ permission }: any) =>
                ({
                  result: allowed.includes(permission.name)
                    ? AuthorizeResult.ALLOW
                    : AuthorizeResult.DENY,
                } as any),
            },
          ],
        ]}
      >
        <AsyncEntityProvider entity={JANE} loading={false} refresh={refresh}>
          <FindProfiles />
          <p>Page</p>
        </AsyncEntityProvider>
      </TestApiProvider>
    </SWRConfig>,
  );

const click = (name: string) =>
  userEvent.click(screen.getByRole('button', { name }));

async function open(allowed?: string[]) {
  await render(allowed);
  const button = await screen.findByRole('button', { name: 'Find profiles' });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
}

describe('FindProfiles', () => {
  it('is only for those who may search', async () => {
    await render(['contacts.contact.write']);
    expect(await screen.findByText('Page')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(contactsApi.getProfileSearchStatus).not.toHaveBeenCalled();
  });

  it('says why it is off', async () => {
    contactsApi.getProfileSearchStatus.mockResolvedValue({
      isAvailable: false,
      reason: 'no-worker',
    });
    await render();
    expect(
      await screen.findByText(/the Sherlock worker isn't running/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Find profiles' }),
    ).toBeDisabled();
  });

  it('suggests usernames, and searches for those that were chosen', async () => {
    contactsApi.startProfileSearch.mockResolvedValue(RUNNING);
    contactsApi.getProfileSearch.mockResolvedValue(DONE);
    await open();
    const known = await screen.findByRole('checkbox', { name: username });
    expect(known).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'jane.e' })).not.toBeChecked();
    expect(
      screen.getByRole('checkbox', { name: 'jane.example' }),
    ).not.toBeChecked();

    await userEvent.click(known);
    await click('Search');
    expect(screen.getByRole('alert')).toHaveTextContent('at least one');
    await userEvent.click(known);
    await userEvent.type(screen.getByRole('textbox'), '@jane');
    await click('Search');
    expect(screen.getByRole('alert')).toHaveTextContent('without @');
    expect(contactsApi.startProfileSearch).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByRole('textbox'));
    await userEvent.type(screen.getByRole('textbox'), 'jane_x, janeexample');
    await click('Search');
    expect(contactsApi.startProfileSearch).toHaveBeenCalledWith('jane', [
      username,
      'jane_x',
    ]);
    expect(await screen.findByText(/3 of 41 checked/)).toBeInTheDocument();
    expect(
      await screen.findByRole(
        'list',
        { name: 'Found profiles' },
        { timeout: 4000 },
      ),
    ).toBeInTheDocument();
  }, 30000);

  it('finds a search that is still going on, and stops it', async () => {
    contactsApi.getLatestProfileSearch.mockResolvedValue(RUNNING);
    contactsApi.getProfileSearch.mockResolvedValue({
      ...RUNNING,
      state: 'cancelled',
    });
    await open();
    expect(await screen.findByText(/3 of 41 checked/)).toBeInTheDocument();
    await click('Stop search');
    expect(contactsApi.cancelProfileSearch).toHaveBeenCalledWith('jane', '1');
    expect(
      await screen.findByText(/was stopped/, {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    await click('Search again');
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
  }, 30000);

  it('adds only what was ticked, with nothing ticked before', async () => {
    contactsApi.getLatestProfileSearch.mockResolvedValue(DONE);
    contactsApi.addFoundProfiles.mockResolvedValue({ commitUrl: 'x' });
    catalogApi.getEntityByRef
      .mockResolvedValueOnce(JANE)
      .mockResolvedValue({ ...JANE, metadata: { name: 'jane', etag: '2' } });
    await open();
    const list = await screen.findByRole('list', { name: 'Found profiles' });
    const boxes = within(list).getAllByRole('checkbox');
    boxes.forEach(box => expect(box).not.toBeChecked());
    expect(screen.getByText('These may be someone else')).toBeInTheDocument();
    // The contact has it, though without the www.
    expect(screen.getByText('GitHub (already saved)')).toBeInTheDocument();
    expect(boxes[0]).toBeDisabled();
    expect(screen.getByText(/^Couldn't check/)).toHaveTextContent('(1)');
    expect(screen.getByText(/the site blocked it/)).toBeInTheDocument();
    expect(screen.getByText(/^Not found/)).toHaveTextContent('(1)');
    expect(screen.getByRole('button', { name: 'Add selected' })).toBeDisabled();

    await userEvent.click(boxes[1]);
    await click('Add selected');
    expect(contactsApi.addFoundProfiles).toHaveBeenCalledWith('jane', '1', [
      GITLAB,
    ]);
    await waitFor(() => expect(refresh).toHaveBeenCalled(), { timeout: 4000 });
  }, 30000);

  it('ticks everything that is not saved at once', async () => {
    const other = 'https://vimeo.com/janeexample';
    contactsApi.getLatestProfileSearch.mockResolvedValue({
      ...DONE,
      results: [
        ...DONE.results.slice(0, 3),
        { username, site: 'Vimeo', status: 'found', url: other },
      ],
    });
    contactsApi.addFoundProfiles.mockResolvedValue({});
    await open();
    const all = await screen.findByRole('checkbox', { name: 'Select all (2)' });
    const gitlab = screen.getByRole('checkbox', { name: /^GitLab/ });
    expect(all).not.toBeChecked();
    await userEvent.click(all);
    expect(gitlab).toBeChecked();
    await userEvent.click(all);
    expect(gitlab).not.toBeChecked();
    await userEvent.click(gitlab);
    expect(all).toBePartiallyChecked();
    await userEvent.click(all);
    await click('Add selected');
    expect(contactsApi.addFoundProfiles).toHaveBeenCalledWith('jane', '1', [
      GITLAB,
      other,
    ]);
  }, 30000);

  it('only shows results to those who may not change contacts', async () => {
    contactsApi.getLatestProfileSearch.mockResolvedValue(DONE);
    await open(['contacts.profiles.search']);
    await screen.findByRole('list', { name: 'Found profiles' });
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add selected' })).toBeNull();
  });
});
