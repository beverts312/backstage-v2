import { TermImportResult } from '@beverts312/backstage-plugin-glossary-common';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  enterText,
  makeTerm,
  mockGlossaryApi,
  renderGlossary,
} from '../../__testUtils__';

const CSV = [
  'name,definition,owner,acronyms',
  'Error Budget,How much unreliability a service may have.,group:sre,',
  'Service Level Objective,A target.,group:sre,SLO',
].join('\n');

function result(overrides: Partial<TermImportResult> = {}): TermImportResult {
  return {
    applied: false,
    summary: { created: 1, updated: 1, unchanged: 0 },
    rows: [
      { row: 2, name: 'Error Budget', action: 'create', slug: 'error-budget' },
      {
        row: 3,
        name: 'Service Level Objective',
        action: 'update',
        slug: 'service-level-objective',
        termId: 'term-1',
      },
    ],
    errors: [],
    ...overrides,
  };
}

async function pasteCsv(text: string) {
  await enterText(await screen.findByRole('textbox', { name: /^CSV/ }), text);
}

describe('ImportTermsPage', () => {
  it('previews and then imports a file', async () => {
    const api = mockGlossaryApi();
    api.importTerms.mockResolvedValueOnce(result()).mockResolvedValueOnce(
      result({
        applied: true,
        rows: result().rows.map(row => ({ ...row, termId: `id-${row.row}` })),
      }),
    );

    renderGlossary('/glossary/import', api);

    expect(
      await screen.findByRole('heading', { name: 'Import terms' }),
    ).toBeInTheDocument();
    await pasteCsv(CSV);
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }));

    expect(api.importTerms).toHaveBeenCalledWith(CSV, { dryRun: true });
    expect(await screen.findByText('Ready to import')).toBeInTheDocument();
    expect(
      screen.getByText('1 to create, 1 to update, 0 unchanged'),
    ).toBeInTheDocument();
    const rows = within(screen.getByRole('table', { name: 'Import rows' }));
    expect(rows.getByText('New')).toBeInTheDocument();
    expect(
      rows.getByRole('link', { name: 'Service Level Objective' }),
    ).toHaveAttribute('href', '/glossary/service-level-objective');
    expect(rows.queryByRole('link', { name: 'Error Budget' })).toBeNull();

    await userEvent.click(
      screen.getByRole('button', { name: 'Import 2 terms' }),
    );
    expect(api.importTerms).toHaveBeenLastCalledWith(CSV, { dryRun: false });
    expect(await screen.findByText('Import complete')).toBeInTheDocument();
    expect(
      screen.getByText('1 created, 1 updated, 0 unchanged'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Error Budget' })).toHaveAttribute(
      'href',
      '/glossary/error-budget',
    );
  });

  it('reads a chosen file', async () => {
    const api = mockGlossaryApi();
    renderGlossary('/glossary/import', api);

    const input = await screen.findByLabelText('CSV file');
    await userEvent.upload(
      input,
      new File([CSV], 'terms.csv', { type: 'text/csv' }),
    );

    expect(await screen.findByText('terms.csv')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: /^CSV/ })).toHaveValue(CSV),
    );
  });

  it('shows problems found in the browser without calling the backend', async () => {
    const api = mockGlossaryApi();
    renderGlossary('/glossary/import', api);

    await pasteCsv('name,definition,owner\nError Budget,,group:sre');

    const problems = await screen.findByRole('list', {
      name: 'Import problems',
    });
    expect(problems).toHaveTextContent(
      'Row 2 (definition): Definition must not be blank',
    );
    expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled();
    expect(api.importTerms).not.toHaveBeenCalled();
  });

  it('shows problems found by the backend', async () => {
    const api = mockGlossaryApi();
    api.importTerms.mockResolvedValue(
      result({
        rows: [],
        summary: { created: 0, updated: 0, unchanged: 0 },
        errors: [
          {
            row: 3,
            field: 'acronyms',
            message:
              "'SLO' is already the name or an alias of the term 'Other'",
          },
        ],
      }),
    );
    renderGlossary('/glossary/import', api);

    await pasteCsv(CSV);
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }));

    expect(
      await screen.findByText('1 problem to fix before importing'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('list', { name: 'Import problems' }),
    ).toHaveTextContent("Row 3 (acronyms): 'SLO' is already the name");
    expect(screen.queryByRole('button', { name: /^Import \d/ })).toBeNull();
  });

  it('says when nothing would change', async () => {
    const api = mockGlossaryApi();
    api.importTerms.mockResolvedValue(
      result({
        summary: { created: 0, updated: 0, unchanged: 1 },
        rows: [
          {
            row: 2,
            name: 'Error Budget',
            action: 'unchanged',
            slug: 'error-budget',
            termId: 'id-1',
          },
        ],
      }),
    );
    renderGlossary('/glossary/import', api);

    await pasteCsv(CSV);
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }));

    expect(await screen.findByText('Nothing to change')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Import \d/ })).toBeNull();
  });

  it('is only for those who may create terms', async () => {
    const api = mockGlossaryApi();
    renderGlossary('/glossary/import', api, {
      deny: ['glossary.term.create'],
    });

    expect(
      await screen.findByText('You cannot import terms'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /^CSV/ })).toBeNull();
  });
});

describe('Import button on the index', () => {
  it('is shown only to those who may create terms', async () => {
    const api = mockGlossaryApi();
    api.listTerms.mockResolvedValue({ items: [makeTerm()], totalCount: 1 });

    const { unmount } = renderGlossary('/glossary', api);
    expect(await screen.findByRole('link', { name: 'Import' })).toHaveAttribute(
      'href',
      '/glossary/import',
    );
    unmount();

    renderGlossary('/glossary', api, { deny: ['glossary.term.create'] });
    expect(
      await screen.findByRole('link', { name: 'Propose a term' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Import' })).toBeNull();
  });
});
