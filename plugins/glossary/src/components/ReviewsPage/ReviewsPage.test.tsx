import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makeChangeRequest,
  makeTerm,
  mockGlossaryApi,
  renderGlossary,
} from '../../__testUtils__';
import { REVIEWS_PAGE_SIZE } from './ReviewsPage';

/** The query of the latest listChangeRequests call. */
function lastQuery(api: ReturnType<typeof mockGlossaryApi>) {
  return api.listChangeRequests.mock.calls.at(-1)?.[0];
}

describe('ReviewsPage', () => {
  it('lists requests awaiting the user’s review', async () => {
    const api = mockGlossaryApi();
    const term = makeTerm();
    api.getTerm.mockResolvedValue(term);
    api.listChangeRequests.mockResolvedValue({
      items: [
        makeChangeRequest({ id: 'cr-1', authorRef: 'user:default/alice' }),
        makeChangeRequest({
          id: 'cr-2',
          action: 'delete',
          termId: term.id,
          proposed: null,
          authorRef: 'user:default/bob',
        }),
      ],
      totalCount: 2,
    });

    renderGlossary('/glossary/reviews', api);

    expect(
      await screen.findByRole('heading', { name: 'Reviews' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('link', {
        name: 'Proposed new term: Error Budget',
      }),
    ).toHaveAttribute('href', '/glossary/change-requests/cr-1');
    expect(
      await screen.findByRole('link', {
        name: 'Suggested deletion: Service Level Objective',
      }),
    ).toHaveAttribute('href', '/glossary/change-requests/cr-2');
    expect(screen.getByText('alice')).toBeInTheDocument();
    expect(lastQuery(api)).toEqual({
      reviewable: true,
      limit: REVIEWS_PAGE_SIZE,
      offset: 0,
    });
  });

  it('says when nothing awaits review', async () => {
    renderGlossary('/glossary/reviews', mockGlossaryApi());
    expect(await screen.findByText('Nothing to review')).toBeInTheDocument();
  });

  it('lists the user’s own proposals, filtered by status', async () => {
    const api = mockGlossaryApi();

    renderGlossary('/glossary/reviews', api, {
      userEntityRef: 'user:default/guest',
    });

    await userEvent.click(
      await screen.findByRole('tab', { name: 'My proposals' }),
    );
    await waitFor(() =>
      expect(lastQuery(api)).toEqual({
        authorRef: 'user:default/guest',
        status: 'open',
        limit: REVIEWS_PAGE_SIZE,
        offset: 0,
      }),
    );
    expect(await screen.findByText('No open suggestions')).toBeInTheDocument();

    api.listChangeRequests.mockResolvedValue({
      items: [makeChangeRequest({ status: 'rejected' })],
      totalCount: 1,
    });
    await userEvent.click(screen.getByRole('button', { name: /Status/ }));
    await userEvent.click(
      await screen.findByRole('option', { name: 'Rejected' }),
    );
    await waitFor(() =>
      expect(lastQuery(api)).toMatchObject({ status: 'rejected' }),
    );
    const list = await screen.findByRole('list', { name: 'Change requests' });
    expect(within(list).getByText('Rejected')).toBeInTheDocument();
  });

  it('opens a tab and status from the URL', async () => {
    const api = mockGlossaryApi();

    renderGlossary('/glossary/reviews?tab=mine&status=any', api);

    await waitFor(() =>
      expect(lastQuery(api)).toEqual({
        authorRef: 'user:default/guest',
        status: undefined,
        limit: REVIEWS_PAGE_SIZE,
        offset: 0,
      }),
    );
    expect(
      await screen.findByText('You have not suggested any changes'),
    ).toBeInTheDocument();
  });

  it('pages through long lists', async () => {
    const api = mockGlossaryApi();
    api.listChangeRequests.mockResolvedValue({
      items: [makeChangeRequest()],
      totalCount: REVIEWS_PAGE_SIZE + 1,
    });

    renderGlossary('/glossary/reviews', api);

    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(lastQuery(api)).toMatchObject({ offset: REVIEWS_PAGE_SIZE }),
    );
  });
});
