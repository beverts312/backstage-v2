import { ResponseError } from '@backstage/errors';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makeChangeRequest,
  makeTerm,
  mockGlossaryApi,
  renderGlossary,
} from '../../__testUtils__';

describe('ChangeRequestPage', () => {
  it('shows a suggested edit with its term and proposed content', async () => {
    const api = mockGlossaryApi();
    const term = makeTerm();
    api.getTerm.mockResolvedValue(term);
    api.getChangeRequest.mockResolvedValue(
      makeChangeRequest({
        action: 'update',
        termId: term.id,
        baseRevisionId: term.currentRevisionId,
        comment: 'Clearer wording',
        proposed: {
          name: 'Service Level Objective',
          definition: 'A **goal** for a service level indicator.',
          aliases: [{ alias: 'SLO', kind: 'acronym' }],
          relatedTermIds: [],
          ownerRef: 'group:default/sre',
        },
      }),
    );

    renderGlossary('/glossary/change-requests/cr-1', api);

    expect(
      await screen.findByRole('heading', { name: 'Suggested edit' }),
    ).toBeInTheDocument();
    expect(api.getChangeRequest).toHaveBeenCalledWith('cr-1');
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByText('Clearer wording')).toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: 'Service Level Objective' }),
    ).toHaveAttribute('href', '/glossary/service-level-objective');
    expect((await screen.findByText('goal')).tagName).toBe('STRONG');
    const aliases = screen.getByRole('grid', { name: 'Proposed aliases' });
    expect(within(aliases).getByText('SLO')).toBeInTheDocument();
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
