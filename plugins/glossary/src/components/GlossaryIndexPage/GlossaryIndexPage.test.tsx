import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GlossaryTerm } from '@beverts312/backstage-plugin-glossary-common';
import {
  makeChangeRequest,
  makeTerm,
  mockGlossaryApi,
  renderGlossary,
} from '../../__testUtils__';
import { PAGE_SIZE } from './GlossaryIndexPage';

const slo = makeTerm();
const budget = makeTerm({
  slug: 'error-budget',
  name: 'Error budget',
  definition:
    '\nHow much *unreliability* an [SLO](/glossary/slo) allows.\n\nMore.',
  aliases: [],
});

/** The query of the latest listTerms call. */
function lastQuery(api: ReturnType<typeof mockGlossaryApi>) {
  return api.listTerms.mock.calls.at(-1)?.[0];
}

function withTerms(...items: GlossaryTerm[]) {
  const api = mockGlossaryApi();
  api.listTerms.mockResolvedValue({ items, totalCount: items.length });
  return api;
}

describe('GlossaryIndexPage', () => {
  it('lists terms with acronyms and the first line of the definition', async () => {
    const api = withTerms(budget, slo);
    renderGlossary('/glossary', api);

    const list = await screen.findByRole('list', { name: 'Terms' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(
      within(items[0]).getByRole('link', { name: 'Error budget' }),
    ).toHaveAttribute('href', '/glossary/error-budget');
    expect(items[0]).toHaveTextContent('How much unreliability an SLO allows.');
    expect(items[0]).not.toHaveTextContent('More.');
    expect(items[1]).toHaveTextContent('SLO');
    expect(screen.getByText('Showing 1–2 of 2 terms')).toBeInTheDocument();
    expect(lastQuery(api)).toEqual({ limit: PAGE_SIZE, offset: 0 });
  });

  it('shows an empty state when there are no terms', async () => {
    renderGlossary('/glossary', withTerms());
    expect(await screen.findByText('No terms yet')).toBeInTheDocument();
  });

  it('searches after typing stops', async () => {
    const api = withTerms(slo);
    renderGlossary('/glossary', api);
    await screen.findByRole('list', { name: 'Terms' });

    api.listTerms.mockResolvedValue({ items: [], totalCount: 0 });
    await userEvent.type(screen.getByRole('searchbox'), 'slo');

    expect(await screen.findByText('No matching terms')).toBeInTheDocument();
    expect(lastQuery(api)).toEqual({ q: 'slo', limit: PAGE_SIZE, offset: 0 });
    // One search for the settled text, not one per keystroke.
    expect(
      api.listTerms.mock.calls.filter(([query]) => query?.q !== undefined),
    ).toHaveLength(1);
  });

  it('jumps to a letter', async () => {
    const api = withTerms(slo);
    renderGlossary('/glossary', api);
    await screen.findByRole('list', { name: 'Terms' });

    await userEvent.click(screen.getByRole('button', { name: 'E' }));
    await waitFor(() =>
      expect(lastQuery(api)).toEqual({
        letter: 'e',
        limit: PAGE_SIZE,
        offset: 0,
      }),
    );
    expect(screen.getByRole('button', { name: 'E' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Other' }));
    await waitFor(() => expect(lastQuery(api)?.letter).toBe('#'));

    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    await waitFor(() => expect(lastQuery(api)?.letter).toBeUndefined());
  });

  it('filters by owner, from the URL or the owner menu', async () => {
    const api = withTerms(slo);
    renderGlossary('/glossary?owner=group%3Adefault%2Fplatform&q=slo', api);

    await screen.findByRole('list', { name: 'Terms' });
    expect(lastQuery(api)).toEqual({
      q: 'slo',
      ownerRef: 'group:default/platform',
      limit: PAGE_SIZE,
      offset: 0,
    });
    expect(screen.getByRole('searchbox')).toHaveValue('slo');

    await userEvent.click(screen.getByRole('button', { name: /Owner/ }));
    await userEvent.click(
      await screen.findByRole('option', { name: 'Site Reliability' }),
    );
    await waitFor(() =>
      expect(lastQuery(api)?.ownerRef).toBe('group:default/sre'),
    );
  });

  it('pages through long lists', async () => {
    const api = mockGlossaryApi();
    const page = Array.from({ length: PAGE_SIZE }, (_, i) =>
      makeTerm({ slug: `term-${i}`, name: `Term ${i}` }),
    );
    api.listTerms.mockResolvedValue({
      items: page,
      totalCount: PAGE_SIZE + 1,
    });
    renderGlossary('/glossary', api);

    await screen.findByText(`Showing 1–${PAGE_SIZE} of ${PAGE_SIZE + 1} terms`);
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();

    api.listTerms.mockResolvedValue({
      items: [makeTerm({ slug: 'last', name: 'Last' })],
      totalCount: PAGE_SIZE + 1,
    });
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(
      await screen.findByText(
        `Showing ${PAGE_SIZE + 1}–${PAGE_SIZE + 1} of ${PAGE_SIZE + 1} terms`,
      ),
    ).toBeInTheDocument();
    expect(lastQuery(api)).toEqual({ limit: PAGE_SIZE, offset: PAGE_SIZE });
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('shows errors', async () => {
    const api = mockGlossaryApi();
    api.listTerms.mockRejectedValue(new Error('Backend is down'));
    renderGlossary('/glossary', api);
    expect(
      (await screen.findAllByText(/Backend is down/)).length,
    ).toBeGreaterThan(0);
  });

  it('offers New term, or Propose a term without create permission', async () => {
    const first = renderGlossary('/glossary', mockGlossaryApi());
    expect(
      await screen.findByRole('link', { name: 'New term' }),
    ).toHaveAttribute('href', '/glossary/new');
    first.unmount();

    renderGlossary('/glossary', mockGlossaryApi(), {
      deny: ['glossary.term.create'],
    });
    expect(
      await screen.findByRole('link', { name: 'Propose a term' }),
    ).toHaveAttribute('href', '/glossary/new');
    expect(
      screen.queryByRole('link', { name: 'New term' }),
    ).not.toBeInTheDocument();
  });

  it('links to the reviews, with the number awaiting review', async () => {
    const api = mockGlossaryApi();
    api.listChangeRequests.mockResolvedValue({
      items: [makeChangeRequest()],
      totalCount: 3,
    });

    renderGlossary('/glossary', api);

    const link = await screen.findByRole('link', {
      name: 'Reviews, 3 awaiting your review',
    });
    expect(link).toHaveAttribute('href', '/glossary/reviews');
    expect(within(link).getByText('3')).toBeInTheDocument();
    expect(api.listChangeRequests).toHaveBeenCalledWith({
      reviewable: true,
      limit: 1,
    });
  });

  it('shows no count when nothing awaits review', async () => {
    renderGlossary('/glossary', mockGlossaryApi());
    expect(
      await screen.findByRole('link', { name: 'Reviews' }),
    ).toHaveAttribute('href', '/glossary/reviews');
  });
});
