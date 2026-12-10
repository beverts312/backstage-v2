import { PageGrant } from '@beverts312/backstage-plugin-pages-common';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makePage,
  makePageWithContent,
  mockPagesApi,
  renderPages,
  responseError,
} from '../__testUtils__';
import { principalName } from './usePrincipalOptions';

const PAGE_ID = '11111111-1111-4111-8111-111111111111';

/** A public page shared with SRE as editors and Bob, not in the catalog. */
function setup(
  grants: PageGrant[] = [
    { principalRef: 'group:default/sre', role: 'editor' },
    { principalRef: 'user:default/bob', role: 'viewer' },
  ],
) {
  const api = mockPagesApi();
  api.getPage.mockResolvedValue(makePageWithContent({ id: PAGE_ID }));
  api.listPages.mockResolvedValue({ items: [makePage({ id: PAGE_ID })] });
  api.getGrants.mockResolvedValue({ grants });
  api.putGrants.mockImplementation(async (_id, saved) => ({ grants: saved }));
  return api;
}

async function openShare() {
  await userEvent.click(
    await screen.findByRole('button', { name: 'More actions' }),
  );
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Share' }));
  const dialog = await screen.findByRole('dialog');
  await within(dialog).findByRole('radiogroup', { name: 'Who can read it' });
  return dialog;
}

function grantRows(dialog: HTMLElement) {
  const table = within(dialog).getByRole('table', {
    name: 'People and groups with access',
  });
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map(row => within(row).getAllByRole('cell')[0].textContent);
}

async function addPrincipal(dialog: HTMLElement, name: string) {
  await userEvent.click(
    within(dialog).getByRole('combobox', { name: /Add a user or group/ }),
  );
  await userEvent.click(await screen.findByRole('option', { name }));
}

async function chooseRole(dialog: HTMLElement, who: string, role: string) {
  await userEvent.click(
    within(dialog).getByRole('button', { name: new RegExp(`Role for ${who}`) }),
  );
  await userEvent.click(await screen.findByRole('option', { name: role }));
}

describe('principalName', () => {
  it('names a user or group from its ref', () => {
    expect(principalName('user:default/bob')).toBe('bob (user)');
    expect(principalName('group:ops/sre')).toBe('ops/sre (group)');
  });
});

describe('SharePageDialog', () => {
  it('shows who the page is shared with, named from the catalog', async () => {
    const api = setup();
    renderPages(`/pages/${PAGE_ID}`, api);
    const dialog = await openShare();

    expect(
      within(dialog).getByRole('radio', { name: /Everyone/ }),
    ).toBeChecked();
    expect(grantRows(dialog)).toEqual([
      'Site Reliability (group)',
      'bob (user)',
    ]);
    expect(api.getGrants).toHaveBeenCalledWith(PAGE_ID);
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('adds, changes and removes grants, and saves them', async () => {
    const api = setup();
    renderPages(`/pages/${PAGE_ID}`, api);
    const dialog = await openShare();

    // Users and groups already granted are not offered again.
    await userEvent.click(
      within(dialog).getByRole('combobox', { name: /Add a user or group/ }),
    );
    expect(
      screen.queryByRole('option', { name: 'Site Reliability (group)' }),
    ).toBeNull();
    await userEvent.click(
      await screen.findByRole('option', { name: 'Alice Adams (user)' }),
    );
    await chooseRole(dialog, 'Alice Adams', 'Can manage');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove bob (user)' }),
    );
    expect(grantRows(dialog)).toEqual([
      'Site Reliability (group)',
      'Alice Adams (user)',
    ]);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(api.putGrants).toHaveBeenCalledWith(PAGE_ID, [
      { principalRef: 'group:default/sre', role: 'editor' },
      { principalRef: 'user:default/alice', role: 'admin' },
    ]);
    expect(api.updatePage).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('finds users and groups by name or by ref', async () => {
    const api = setup([]);
    renderPages(`/pages/${PAGE_ID}`, api);
    const dialog = await openShare();

    await userEvent.type(
      within(dialog).getByRole('combobox', { name: /Add a user or group/ }),
      'sre',
    );
    expect(
      await screen.findByRole('option', { name: /Site Reliability \(group\)/ }),
    ).toBeVisible();
    expect(screen.getAllByRole('option')).toHaveLength(1);
  });

  it('restricts a page to a group of viewers', async () => {
    const api = setup([]);
    api.updatePage.mockResolvedValue(
      makePage({ id: PAGE_ID, visibility: 'restricted' }),
    );
    renderPages(`/pages/${PAGE_ID}`, api);
    const dialog = await openShare();
    expect(
      within(dialog).getByText('Not shared with anyone yet.'),
    ).toBeVisible();

    await userEvent.click(
      within(dialog).getByRole('radio', { name: /Only its owner/ }),
    );
    await addPrincipal(dialog, 'platform (group)');
    api.getPage.mockResolvedValue(
      makePageWithContent({ id: PAGE_ID, visibility: 'restricted' }),
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(api.updatePage).toHaveBeenCalledWith(PAGE_ID, {
      visibility: 'restricted',
    });
    expect(api.putGrants).toHaveBeenCalledWith(PAGE_ID, [
      { principalRef: 'group:default/platform', role: 'viewer' },
    ]);
    // Visibility is saved first, while the user still manages the page.
    expect(api.updatePage.mock.invocationCallOrder[0]).toBeLessThan(
      api.putGrants.mock.invocationCallOrder[0],
    );
    // The page is loaded again and shown as restricted.
    expect(await screen.findByText('Restricted')).toBeVisible();
  });

  it('keeps the dialog open with the error when saving fails', async () => {
    const api = setup();
    api.putGrants.mockRejectedValue(
      await responseError(
        400,
        'InputError',
        'Each user or group may only appear once',
      ),
    );
    renderPages(`/pages/${PAGE_ID}`, api);
    const dialog = await openShare();

    await chooseRole(dialog, 'bob', 'Can edit');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText(
        /Could not save who has access: .*only appear once/,
      ),
    ).toBeVisible();
    expect(screen.getByRole('dialog')).toBeVisible();
  });
});
