import { ResponseError } from '@backstage/errors';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  conflictError,
  makeChangeRequest,
  makeRevision,
  makeTerm,
  mockGlossaryApi,
  renderGlossary,
} from '../../__testUtils__';

const ALICE = 'user:default/alice';

/** An open suggested edit by Alice, and the API that serves it. */
function setUpEdit(
  overrides: Parameters<typeof makeChangeRequest>[0] = {},
  termOverrides: Parameters<typeof makeTerm>[0] = {},
) {
  const api = mockGlossaryApi();
  const term = makeTerm(termOverrides);
  const base = makeRevision(makeTerm(), { id: 'rev-service-level-objective' });
  api.getTerm.mockResolvedValue(term);
  api.getTermRevision.mockResolvedValue(base);
  const request = makeChangeRequest({
    action: 'update',
    termId: term.id,
    baseRevisionId: 'rev-service-level-objective',
    authorRef: ALICE,
    comment: 'Clearer wording',
    proposed: {
      name: 'Service Level Objective',
      definition: 'A **goal** for a service level indicator.',
      aliases: [
        { alias: 'SLO', kind: 'acronym' },
        { alias: 'Objective', kind: 'synonym' },
      ],
      relatedTermIds: [],
      ownerRef: 'group:default/sre',
    },
    ...overrides,
  });
  api.getChangeRequest.mockResolvedValue(request);
  return { api, term, request };
}

describe('ChangeRequestPage', () => {
  it('shows a suggested edit as a diff against its base revision', async () => {
    const { api, term } = setUpEdit();

    renderGlossary('/glossary/change-requests/cr-1', api);

    expect(
      await screen.findByRole('heading', { name: 'Suggested edit' }),
    ).toBeInTheDocument();
    expect(api.getChangeRequest).toHaveBeenCalledWith('cr-1');
    expect(api.getTermRevision).toHaveBeenCalledWith(
      term.id,
      'rev-service-level-objective',
    );
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: 'Service Level Objective' }),
    ).toHaveAttribute('href', '/glossary/service-level-objective');

    const definition = await screen.findByTestId('definition-diff');
    const added = [...definition.querySelectorAll('ins')].map(
      el => el.textContent,
    );
    const removed = [...definition.querySelectorAll('del')].map(
      el => el.textContent,
    );
    expect(added.join(' ')).toContain('goal');
    expect(removed.join(' ')).toContain('target');

    const aliases = screen.getByRole('list', { name: 'Alias changes' });
    expect(within(aliases).getByText('Objective (synonym)').tagName).toBe(
      'INS',
    );
    expect(
      within(aliases).getByText('Reliability target (synonym)').tagName,
    ).toBe('DEL');
    expect(within(aliases).getByText('SLO (acronym)').tagName).not.toMatch(
      /INS|DEL/,
    );
    expect(
      screen.getByText('No change to the name, related terms and owner.'),
    ).toBeInTheDocument();

    const conversation = screen.getByRole('list', { name: 'Conversation' });
    expect(within(conversation).getByText('Clearer wording')).toBeVisible();
  });

  it('previews the proposed term', async () => {
    const { api } = setUpEdit();

    renderGlossary('/glossary/change-requests/cr-1', api);

    await userEvent.click(await screen.findByRole('tab', { name: 'Preview' }));
    expect((await screen.findByText('goal')).tagName).toBe('STRONG');
    const aliases = screen.getByRole('grid', { name: 'Proposed aliases' });
    expect(within(aliases).getByText('Objective')).toBeInTheDocument();
  });

  it('shows a new term as all added, and a name change as before and after', async () => {
    const api = mockGlossaryApi();
    api.getChangeRequest.mockResolvedValue(
      makeChangeRequest({ authorRef: ALICE }),
    );

    renderGlossary('/glossary/change-requests/cr-1', api);

    expect((await screen.findByText('Error Budget')).tagName).toBe('INS');
    expect(api.getTermRevision).not.toHaveBeenCalled();
    expect(screen.queryByText(/No change to/)).not.toBeInTheDocument();
  });

  it('shows a deletion as the term removed', async () => {
    const { api } = setUpEdit({ action: 'delete', proposed: null });

    renderGlossary('/glossary/change-requests/cr-1', api);

    expect(
      await screen.findByRole('heading', { name: 'Suggested deletion' }),
    ).toBeInTheDocument();
    expect(
      (await screen.findByText('Service Level Objective', { selector: 'del' }))
        .textContent,
    ).toBe('Service Level Objective');
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  it('lets a reviewer approve with a comment', async () => {
    const { api, request } = setUpEdit();
    api.getChangeRequest.mockResolvedValueOnce(request).mockResolvedValue({
      ...request,
      status: 'approved',
      reviewerRef: 'user:default/guest',
      reviewComment: 'Thanks!',
    });
    api.approveChangeRequest.mockResolvedValue(request);

    renderGlossary('/glossary/change-requests/cr-1', api);

    await userEvent.click(
      await screen.findByRole('button', { name: 'Approve' }),
    );
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(
      within(dialog).getByRole('textbox', { name: 'Comment (optional)' }),
      'Thanks!',
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Approve' }),
    );

    expect(api.approveChangeRequest).toHaveBeenCalledWith('cr-1', 'Thanks!');
    expect(await screen.findByText('Approved')).toBeInTheDocument();
    expect(screen.getByText('approved it')).toBeInTheDocument();
    expect(screen.getByText('Thanks!')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Approve' }),
    ).not.toBeInTheDocument();
  });

  it('explains a refused approval', async () => {
    const { api } = setUpEdit();
    api.approveChangeRequest.mockRejectedValue(
      await conflictError('Name is taken', {
        conflictingTerm: { id: 'x', slug: 'objective', name: 'Objective' },
        conflictingAlias: 'Objective',
      }),
    );

    renderGlossary('/glossary/change-requests/cr-1', api);

    await userEvent.click(
      await screen.findByRole('button', { name: 'Approve' }),
    );
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Approve' }),
    );
    expect(
      await within(dialog).findByText(/"Objective" is now used by Objective/),
    ).toBeInTheDocument();
  });

  it('requires a comment to reject', async () => {
    const { api, request } = setUpEdit();
    api.rejectChangeRequest.mockResolvedValue({
      ...request,
      status: 'rejected',
    });

    renderGlossary('/glossary/change-requests/cr-1', api);

    await userEvent.click(
      await screen.findByRole('button', { name: 'Reject' }),
    );
    const dialog = await screen.findByRole('dialog');
    const submit = within(dialog).getByRole('button', { name: 'Reject' });
    expect(submit).toBeDisabled();
    await userEvent.type(
      within(dialog).getByRole('textbox', {
        name: /Why are you rejecting it/,
      }),
      'Too vague',
    );
    await userEvent.click(submit);

    expect(api.rejectChangeRequest).toHaveBeenCalledWith('cr-1', 'Too vague');
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  });

  it('warns and disables Approve when the term changed since the suggestion', async () => {
    const { api } = setUpEdit({}, { currentRevisionId: 'rev-newer' });

    renderGlossary('/glossary/change-requests/cr-1', api);

    expect(
      await screen.findByText(
        'This term changed since the suggestion was made',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeEnabled();
  });

  it('hides review actions without the review permission', async () => {
    const { api } = setUpEdit();

    renderGlossary('/glossary/change-requests/cr-1', api, {
      deny: ['glossary.changeRequest.review'],
    });

    expect(
      await screen.findByRole('heading', { name: 'Suggested edit' }),
    ).toBeInTheDocument();
    await screen.findByTestId('definition-diff');
    expect(
      screen.queryByRole('button', { name: 'Approve' }),
    ).not.toBeInTheDocument();
  });

  it('needs the create permission to review a new term', async () => {
    const api = mockGlossaryApi();
    api.getChangeRequest.mockResolvedValue(
      makeChangeRequest({ authorRef: ALICE }),
    );

    renderGlossary('/glossary/change-requests/cr-1', api, {
      deny: ['glossary.term.create'],
    });

    expect(
      await screen.findByRole('heading', { name: 'Proposed new term' }),
    ).toBeInTheDocument();
    await screen.findByText('Error Budget');
    expect(
      screen.queryByRole('button', { name: 'Approve' }),
    ).not.toBeInTheDocument();
  });

  it('does not offer review actions on closed requests or to the author', async () => {
    const { api, request } = setUpEdit({ status: 'rejected' });

    const { unmount } = renderGlossary('/glossary/change-requests/cr-1', api);
    expect(await screen.findByText('Rejected')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Approve' }),
    ).not.toBeInTheDocument();
    unmount();

    api.getChangeRequest.mockResolvedValue({ ...request, status: 'open' });
    renderGlossary('/glossary/change-requests/cr-1', api, {
      userEntityRef: ALICE,
    });
    expect(
      await screen.findByRole('button', { name: 'Withdraw' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Approve' }),
    ).not.toBeInTheDocument();
  });

  it('lets the author withdraw an open request', async () => {
    const api = mockGlossaryApi();
    const request = makeChangeRequest();
    api.getChangeRequest
      .mockResolvedValueOnce(request)
      .mockResolvedValueOnce({ ...request, status: 'withdrawn' });
    api.withdrawChangeRequest.mockResolvedValue({
      ...request,
      status: 'withdrawn',
    });

    renderGlossary('/glossary/change-requests/cr-1', api);

    await userEvent.click(
      await screen.findByRole('button', { name: 'Withdraw' }),
    );
    expect(api.withdrawChangeRequest).toHaveBeenCalledWith('cr-1');
    expect(await screen.findByText('Withdrawn')).toBeInTheDocument();
    expect(screen.getByText('withdrew it')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Withdraw' }),
    ).not.toBeInTheDocument();
  });

  it('does not offer Withdraw to anyone else', async () => {
    const api = mockGlossaryApi();
    api.getChangeRequest.mockResolvedValue(makeChangeRequest());

    renderGlossary('/glossary/change-requests/cr-1', api, {
      userEntityRef: 'user:default/someone-else',
    });

    expect(
      await screen.findByRole('heading', { name: 'Proposed new term' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Withdraw' }),
    ).not.toBeInTheDocument();
  });

  it('says when there is no such request', async () => {
    const api = mockGlossaryApi();
    api.getChangeRequest.mockRejectedValue(
      await ResponseError.fromResponse(
        new Response(
          JSON.stringify({
            error: { name: 'NotFoundError', message: 'Not found' },
            response: { statusCode: 404 },
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    renderGlossary('/glossary/change-requests/nope', api);

    expect(
      await screen.findByText('Change request not found'),
    ).toBeInTheDocument();
  });
});
