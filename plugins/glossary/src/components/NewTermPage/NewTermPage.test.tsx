import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makeChangeRequest,
  makeTerm,
  mockGlossaryApi,
  renderGlossary,
} from '../../__testUtils__';

async function fillIn() {
  // The owner defaults to the signed-in user.
  const owner = await screen.findByRole('combobox', { name: /^Owner/ });
  await waitFor(() => expect(owner).toHaveValue('guest (user)'));
  await userEvent.type(
    screen.getByRole('textbox', { name: /^Name/ }),
    'Error Budget',
  );
  await userEvent.type(
    screen.getByRole('textbox', { name: /^Definition/ }),
    'How much unreliability a service may have.',
  );
}

describe('NewTermPage', () => {
  it('creates a term and opens it', async () => {
    const api = mockGlossaryApi();
    const created = makeTerm({ slug: 'error-budget', name: 'Error Budget' });
    api.createTerm.mockResolvedValue(created);
    api.getTerm.mockResolvedValue(created);

    renderGlossary('/glossary/new', api);

    expect(
      await screen.findByRole('heading', { name: 'New term' }),
    ).toBeInTheDocument();
    await fillIn();
    await userEvent.click(screen.getByRole('button', { name: 'Create term' }));

    expect(api.createTerm).toHaveBeenCalledWith({
      name: 'Error Budget',
      definition: 'How much unreliability a service may have.',
      aliases: [],
      relatedTermIds: [],
      ownerRef: 'user:default/guest',
    });
    expect(
      await screen.findByRole('heading', { name: 'Error Budget' }),
    ).toBeInTheDocument();
    expect(api.getTerm).toHaveBeenCalledWith('error-budget');
  });

  it('proposes a term for review', async () => {
    const api = mockGlossaryApi();
    api.createChangeRequest.mockResolvedValue(
      makeChangeRequest({ id: 'cr-3' }),
    );

    renderGlossary('/glossary/new', api, { deny: ['glossary.term.create'] });

    expect(
      await screen.findByRole('heading', { name: 'Propose a term' }),
    ).toBeInTheDocument();
    await fillIn();
    await userEvent.type(
      screen.getByRole('textbox', { name: /Comment for the reviewer/ }),
      'We say this a lot',
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Send for review' }),
    );

    expect(api.createTerm).not.toHaveBeenCalled();
    expect(api.createChangeRequest).toHaveBeenCalledWith({
      action: 'create',
      proposed: expect.objectContaining({ name: 'Error Budget' }),
      comment: 'We say this a lot',
    });
    expect(
      await screen.findByRole('link', { name: 'View your change request' }),
    ).toHaveAttribute('href', '/glossary/change-requests/cr-3');
  });

  it('turns away those who may neither create nor propose', async () => {
    renderGlossary('/glossary/new', mockGlossaryApi(), {
      deny: ['glossary.term.create', 'glossary.changeRequest.create'],
    });

    expect(await screen.findByText('You cannot add terms')).toBeInTheDocument();
    expect(
      screen.queryByRole('textbox', { name: /^Name/ }),
    ).not.toBeInTheDocument();
  });
});
