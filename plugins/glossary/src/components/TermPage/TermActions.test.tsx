import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makeChangeRequest,
  makeTerm,
  mockGlossaryApi,
  renderGlossary,
} from '../../__testUtils__';

const DENY_DIRECT = ['glossary.term.update', 'glossary.term.delete'];

describe('TermPage actions', () => {
  it('offers Edit and Delete to those who may change the term', async () => {
    const api = mockGlossaryApi();
    api.getTerm.mockResolvedValue(makeTerm());

    renderGlossary('/glossary/service-level-objective', api);

    expect(await screen.findByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/glossary/service-level-objective/edit',
    );
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(screen.queryByText('Suggest an edit')).not.toBeInTheDocument();
  });

  it('offers suggestions to everyone else', async () => {
    const api = mockGlossaryApi();
    api.getTerm.mockResolvedValue(makeTerm());

    renderGlossary('/glossary/service-level-objective', api, {
      deny: DENY_DIRECT,
    });

    expect(
      await screen.findByRole('link', { name: 'Suggest an edit' }),
    ).toHaveAttribute('href', '/glossary/service-level-objective/edit');
    expect(
      screen.getByRole('button', { name: 'Suggest deletion' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Edit' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Delete' }),
    ).not.toBeInTheDocument();
  });

  it('shows no actions to those who may not even propose', async () => {
    const api = mockGlossaryApi();
    api.getTerm.mockResolvedValue(makeTerm());

    renderGlossary('/glossary/service-level-objective', api, {
      deny: [...DENY_DIRECT, 'glossary.changeRequest.create'],
    });

    expect(
      await screen.findByRole('button', { name: 'History' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Suggest an edit')).not.toBeInTheDocument();
    expect(screen.queryByText('Suggest deletion')).not.toBeInTheDocument();
  });

  it('deletes a term after confirming, and returns to the index', async () => {
    const api = mockGlossaryApi();
    const term = makeTerm();
    api.getTerm.mockResolvedValue(term);

    renderGlossary('/glossary/service-level-objective', api);

    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );
    expect(
      await screen.findByRole('heading', {
        name: 'Delete Service Level Objective?',
      }),
    ).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: 'Delete' });
    await userEvent.click(buttons[buttons.length - 1]);

    expect(api.deleteTerm).toHaveBeenCalledWith(term.id);
    await waitFor(() => expect(api.listTerms).toHaveBeenCalled());
    expect(
      await screen.findByRole('searchbox', { name: 'Search' }),
    ).toBeInTheDocument();
  });

  it('suggests a deletion with a comment', async () => {
    const api = mockGlossaryApi();
    const term = makeTerm();
    api.getTerm.mockResolvedValue(term);
    api.createChangeRequest.mockResolvedValue(
      makeChangeRequest({ id: 'cr-9', action: 'delete', termId: term.id }),
    );

    renderGlossary('/glossary/service-level-objective', api, {
      deny: DENY_DIRECT,
    });

    await userEvent.click(
      await screen.findByRole('button', { name: 'Suggest deletion' }),
    );
    await userEvent.type(
      await screen.findByLabelText('Why should it be deleted?'),
      'Nobody uses it',
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Send for review' }),
    );

    expect(api.createChangeRequest).toHaveBeenCalledWith({
      action: 'delete',
      termId: term.id,
      baseRevisionId: term.currentRevisionId,
      comment: 'Nobody uses it',
    });
    expect(
      await screen.findByText('Your suggestion was sent for review'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'View your change request' }),
    ).toHaveAttribute('href', '/glossary/change-requests/cr-9');
  });
});
