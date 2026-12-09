import { ResponseError } from '@backstage/errors';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makeChangeRequest,
  makeRevision,
  makeTerm,
  mockGlossaryApi,
  renderGlossary,
} from '../../__testUtils__';

describe('TermPage', () => {
  it('shows a term by slug', async () => {
    const api = mockGlossaryApi();
    const term = makeTerm({
      relatedTerms: [
        { id: 'id-sli', slug: 'service-level-indicator', name: 'SLI' },
      ],
    });
    api.getTerm.mockResolvedValue(term);

    renderGlossary('/glossary/service-level-objective', api);

    expect(
      await screen.findByRole('heading', { name: 'Service Level Objective' }),
    ).toBeInTheDocument();
    expect(api.getTerm).toHaveBeenCalledWith('service-level-objective');
    expect((await screen.findByText('target')).tagName).toBe('STRONG');

    const aliases = screen.getByRole('grid', { name: 'Aliases' });
    expect(within(aliases).getByText('SLO')).toBeInTheDocument();
    expect(within(aliases).getByText('Acronym')).toBeInTheDocument();
    expect(within(aliases).getByText('Reliability target')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'SLI' })).toHaveAttribute(
      'href',
      '/glossary/service-level-indicator',
    );
    expect(screen.getByText('sre')).toBeInTheDocument();
    expect(screen.getByText('Last updated')).toBeInTheDocument();
  });

  it('shows the revision history', async () => {
    const api = mockGlossaryApi();
    const term = makeTerm();
    api.getTerm.mockResolvedValue(term);
    api.listTermRevisions.mockResolvedValue({
      items: [
        makeRevision(term, {
          authorRef: 'user:default/bob',
          approvedBy: 'user:default/dana',
          changeRequestId: 'cr-1',
        }),
        makeRevision(term, {
          id: 'rev-first',
          createdAt: term.createdAt,
        }),
      ],
      totalCount: 2,
    });

    renderGlossary('/glossary/service-level-objective', api);
    await userEvent.click(
      await screen.findByRole('button', { name: 'History' }),
    );

    const revisions = await screen.findByRole('list', { name: 'Revisions' });
    const items = within(revisions).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('(current)');
    expect(items[0]).toHaveTextContent('By bob, approved by dana');
    expect(items[1]).toHaveTextContent('(created)');
    expect(items[1]).toHaveTextContent('By alice');
    expect(api.listTermRevisions).toHaveBeenCalledWith(term.id, {
      limit: 100,
    });
  });

  it('says when a term does not exist', async () => {
    const api = mockGlossaryApi();
    api.getTerm.mockRejectedValue(
      await ResponseError.fromResponse(
        new Response(
          JSON.stringify({
            error: { name: 'NotFoundError', message: 'not found' },
            request: { method: 'GET', url: '/terms/nope' },
            response: { statusCode: 404 },
          }),
          { status: 404, statusText: 'Not Found' },
        ) as any,
      ),
    );

    renderGlossary('/glossary/nope', api);

    expect(await screen.findByText('Term not found')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Back to the glossary' }),
    ).toHaveAttribute('href', '/glossary');
  });

  it('shows other errors', async () => {
    const api = mockGlossaryApi();
    api.getTerm.mockRejectedValue(new Error('Backend is down'));

    renderGlossary('/glossary/service-level-objective', api);

    expect(
      (await screen.findAllByText(/Backend is down/)).length,
    ).toBeGreaterThan(0);
  });

  it('lists open suggestions for the term', async () => {
    const api = mockGlossaryApi();
    const term = makeTerm();
    api.getTerm.mockResolvedValue(term);
    api.listChangeRequests.mockResolvedValue({
      items: [
        makeChangeRequest({
          id: 'cr-7',
          action: 'update',
          termId: term.id,
          authorRef: 'user:default/alice',
        }),
      ],
      totalCount: 1,
    });

    renderGlossary('/glossary/service-level-objective', api);

    expect(
      await screen.findByText('1 open suggestion for this term'),
    ).toBeInTheDocument();
    expect(api.listChangeRequests).toHaveBeenCalledWith({
      termId: term.id,
      status: 'open',
      limit: 10,
    });
    const list = screen.getByRole('list', { name: 'Open suggestions' });
    expect(
      within(list).getByRole('link', { name: 'Suggested edit' }),
    ).toHaveAttribute('href', '/glossary/change-requests/cr-7');
    expect(within(list).getByText('alice')).toBeInTheDocument();
  });

  it('says nothing when there are no open suggestions', async () => {
    const api = mockGlossaryApi();
    api.getTerm.mockResolvedValue(makeTerm());

    renderGlossary('/glossary/service-level-objective', api);

    await screen.findByRole('heading', { name: 'Service Level Objective' });
    expect(api.listChangeRequests).toHaveBeenCalled();
    expect(screen.queryByText(/open suggestion/)).not.toBeInTheDocument();
  });
});
