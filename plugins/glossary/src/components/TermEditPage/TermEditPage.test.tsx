import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  conflictError,
  enterText,
  makeChangeRequest,
  makeTerm,
  mockGlossaryApi,
  renderGlossary,
} from '../../__testUtils__';

const EDIT_PATH = '/glossary/service-level-objective/edit';

async function rename(name: string) {
  const field = await screen.findByRole('textbox', { name: /^Name/ });
  await userEvent.clear(field);
  await enterText(field, name);
}

describe('TermEditPage', () => {
  it('saves an edit against the current revision', async () => {
    const api = mockGlossaryApi();
    const term = makeTerm();
    api.getTerm.mockResolvedValue(term);
    api.updateTerm.mockImplementation(async (_ref, { term: input }) => ({
      ...term,
      ...input,
      relatedTerms: [],
    }));

    renderGlossary(EDIT_PATH, api);

    expect(
      await screen.findByRole('heading', {
        name: 'Edit Service Level Objective',
      }),
    ).toBeInTheDocument();
    await rename('Service Level Objectives');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(api.updateTerm).toHaveBeenCalledWith('service-level-objective', {
      baseRevisionId: term.currentRevisionId,
      term: {
        name: 'Service Level Objectives',
        definition: term.definition,
        aliases: term.aliases,
        relatedTermIds: [],
        ownerRef: 'group:default/sre',
      },
    });
    // Back on the term's page.
    expect(
      await screen.findByRole('button', { name: 'History' }),
    ).toBeInTheDocument();
  });

  it('offers to reload when the term changed meanwhile', async () => {
    const api = mockGlossaryApi();
    api.getTerm
      .mockResolvedValueOnce(makeTerm())
      .mockResolvedValueOnce(
        makeTerm({ name: 'SLO (newer)', currentRevisionId: 'rev-2' }),
      );
    api.updateTerm.mockRejectedValue(
      await conflictError(
        "Term 'service-level-objective' has changed since revision rev-service-level-objective",
      ),
    );

    renderGlossary(EDIT_PATH, api);

    await rename('Mine');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('This term changed since you started editing'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));

    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: /^Name/ })).toHaveValue(
        'SLO (newer)',
      ),
    );
    expect(api.getTerm).toHaveBeenCalledTimes(2);
    expect(
      screen.queryByText('This term changed since you started editing'),
    ).not.toBeInTheDocument();
  });

  it('sends a suggestion for those who may not edit', async () => {
    const api = mockGlossaryApi();
    const term = makeTerm();
    api.getTerm.mockResolvedValue(term);
    api.createChangeRequest.mockResolvedValue(
      makeChangeRequest({ id: 'cr-7', action: 'update', termId: term.id }),
    );

    renderGlossary(EDIT_PATH, api, { deny: ['glossary.term.update'] });

    expect(
      await screen.findByRole('heading', {
        name: 'Suggest an edit to Service Level Objective',
      }),
    ).toBeInTheDocument();
    await rename('SLOs');
    await enterText(
      screen.getByRole('textbox', { name: /Comment for the reviewer/ }),
      'Plural reads better',
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Send for review' }),
    );

    expect(api.updateTerm).not.toHaveBeenCalled();
    expect(api.createChangeRequest).toHaveBeenCalledWith({
      action: 'update',
      termId: term.id,
      baseRevisionId: term.currentRevisionId,
      proposed: expect.objectContaining({ name: 'SLOs' }),
      comment: 'Plural reads better',
    });
    expect(
      await screen.findByRole('link', { name: 'View your change request' }),
    ).toHaveAttribute('href', '/glossary/change-requests/cr-7');
  });

  it('explains a second open suggestion', async () => {
    const api = mockGlossaryApi();
    api.getTerm.mockResolvedValue(makeTerm());
    api.createChangeRequest.mockRejectedValue(
      await conflictError(
        'You already have an open change request for this term',
      ),
    );

    renderGlossary(EDIT_PATH, api, { deny: ['glossary.term.update'] });

    await userEvent.click(
      await screen.findByRole('button', { name: 'Send for review' }),
    );
    expect(
      await screen.findByText(
        'You already have an open suggestion for this term',
      ),
    ).toBeInTheDocument();
  });

  it('checks the form before saving', async () => {
    const api = mockGlossaryApi();
    api.getTerm.mockResolvedValue(makeTerm());

    renderGlossary(EDIT_PATH, api);

    await userEvent.clear(
      await screen.findByRole('textbox', { name: /^Name/ }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add alias' }));
    await userEvent.type(
      screen.getByRole('textbox', { name: /^Alias 3/ }),
      'slo',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findAllByRole('alert')).not.toHaveLength(0);
    expect(screen.getByRole('textbox', { name: /^Name/ })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByRole('textbox', { name: /^Alias 3/ })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(api.updateTerm).not.toHaveBeenCalled();
  });

  it('marks the alias that another term already uses', async () => {
    const api = mockGlossaryApi();
    api.getTerm.mockResolvedValue(makeTerm());
    api.updateTerm.mockRejectedValue(
      await conflictError("'SLO' is already used by 'Error Budget'", {
        conflictingTerm: {
          id: 'id-error-budget',
          slug: 'error-budget',
          name: 'Error Budget',
        },
        conflictingAlias: 'slo',
      }),
    );

    renderGlossary(EDIT_PATH, api);

    await userEvent.click(await screen.findByRole('button', { name: 'Save' }));

    expect(
      await screen.findByRole('link', { name: 'Error Budget' }),
    ).toHaveAttribute('href', '/glossary/error-budget');
    expect(screen.getByRole('textbox', { name: /^Alias 1/ })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByRole('textbox', { name: /^Name/ })).not.toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('picks related terms by searching, leaving out the term itself', async () => {
    const api = mockGlossaryApi();
    const term = makeTerm();
    const sli = makeTerm({
      // Related terms are referred to by id, which must be a UUID.
      id: '7c1c7a1e-4f53-4d0b-9a55-6c1f0b7d2c11',
      slug: 'service-level-indicator',
      name: 'Service Level Indicator',
    });
    api.getTerm.mockResolvedValue(term);
    api.listTerms.mockResolvedValue({ items: [term, sli], totalCount: 2 });
    api.updateTerm.mockResolvedValue(term);

    renderGlossary(EDIT_PATH, api);

    await userEvent.type(
      await screen.findByRole('combobox', { name: /^Related terms/ }),
      'service',
    );
    const option = await screen.findByRole('option', {
      name: 'Service Level Indicator',
    });
    expect(api.listTerms).toHaveBeenCalledWith({ q: 'service', limit: 20 });
    expect(
      screen.queryByRole('option', { name: 'Service Level Objective' }),
    ).not.toBeInTheDocument();
    await userEvent.click(option);

    await waitFor(() =>
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument(),
    );
    const chosen = await screen.findByRole('grid', {
      name: 'Chosen related terms',
    });
    expect(within(chosen).getByText('Service Level Indicator')).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(api.updateTerm).toHaveBeenCalledWith(
      'service-level-objective',
      expect.objectContaining({
        term: expect.objectContaining({ relatedTermIds: [sli.id] }),
      }),
    );
  });
});
