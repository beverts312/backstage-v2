import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makePage,
  makePageWithContent,
  mockPagesApi,
  renderPages,
} from '../../__testUtils__';

const PAGE_ID = '11111111-1111-4111-8111-111111111111';

function setup() {
  const api = mockPagesApi();
  const page = makePage({ id: PAGE_ID, title: 'Runbook', labels: ['ops'] });
  api.getPage.mockResolvedValue(makePageWithContent({ ...page }));
  api.listPages.mockResolvedValue({ items: [page] });
  api.listLabels.mockResolvedValue({
    items: [
      { name: 'ops', protected: false, canSet: true },
      {
        name: 'release-notes',
        protected: true,
        ownerRef: 'group:default/sre',
        description: 'Shown in the release feed',
        canSet: false,
      },
    ],
  });
  api.updatePage.mockResolvedValue(page);
  return api;
}

async function openLabels() {
  await userEvent.click(
    await screen.findByRole('button', { name: 'More actions' }),
  );
  await userEvent.click(
    await screen.findByRole('menuitem', { name: 'Labels' }),
  );
  return screen.findByRole('dialog');
}

describe('labels dialog', () => {
  it('shows the page labels as badges', async () => {
    renderPages(`/pages/${PAGE_ID}`, setup());
    expect(await screen.findByText('ops')).toBeInTheDocument();
  });

  it('disables protected labels the user does not own', async () => {
    renderPages(`/pages/${PAGE_ID}`, setup());
    const dialog = await openLabels();
    const protectedBox = await within(dialog).findByRole('checkbox', {
      name: /release-notes/,
    });
    expect(protectedBox).toBeDisabled();
    expect(
      within(dialog).getByText(/Only group:default\/sre can set it/),
    ).toBeVisible();
  });

  it('adds a new standard label and saves the set', async () => {
    const api = setup();
    renderPages(`/pages/${PAGE_ID}`, api);
    const dialog = await openLabels();

    await userEvent.type(
      await within(dialog).findByRole('textbox', { name: /Add a label/ }),
      'news',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(api.updatePage).toHaveBeenCalledWith(PAGE_ID, {
      labels: ['ops', 'news'],
    });
  });

  it('rejects an invalid new label', async () => {
    renderPages(`/pages/${PAGE_ID}`, setup());
    const dialog = await openLabels();
    await userEvent.type(
      await within(dialog).findByRole('textbox', { name: /Add a label/ }),
      'Not Valid!',
    );
    expect(within(dialog).getByRole('button', { name: 'Add' })).toBeDisabled();
  });
});
