import {
  PolicyImportItem,
  PolicyImportResult,
} from '@beverts312/backstage-plugin-security-common';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { failure } from './__testUtils__';
import { policy, renderPage } from './__testUtils__/renderPage';

const render: typeof renderPage = (overrides, options) =>
  renderPage(overrides, { path: '/security/policies', ...options });

const item = (
  id: string,
  action: PolicyImportItem['action'],
): PolicyImportItem => ({
  id,
  name: `Name of ${id}`,
  action,
  changes: action === 'create' ? [] : ['severity'],
  ...(action === 'conflict' && {
    conflict: {
      fields: ['severity'],
      revision: 4,
      updatedBy: 'user:default/bob',
      updatedAt: '2027-01-10T10:00:00Z',
    },
  }),
});

function resultOf(
  policies: PolicyImportItem[],
  more: Partial<PolicyImportResult> = {},
): PolicyImportResult {
  const none = {
    create: 0,
    update: 0,
    unchanged: 0,
    kept: 0,
    retired: 0,
    conflict: 0,
  };
  const summary = { ...none };
  const frameworks = { summary: none, items: [] };
  policies.forEach(({ action }) => summary[action]++);
  return { applied: false, summary, policies, frameworks, errors: [], ...more };
}

async function chooseFile(text = 'version: 1') {
  await userEvent.click(await screen.findByRole('button', { name: 'Import' }));
  await userEvent.upload(
    await screen.findByLabelText('File'),
    new File([text], 'policies.yaml'),
  );
  return within(screen.getByRole('dialog'));
}

describe('policies page', () => {
  it('lists the policies, page by page', async () => {
    const api = render({
      listPolicies: async query => ({
        items: [
          policy(query.offset ? 'P_51' : 'P_1', {
            targets: [
              { kind: 'Resource', type: 'database', vendor: 'aws' },
              { kind: 'API' },
            ],
          }),
        ],
        totalCount: 51,
      }),
    });
    const row = await screen.findByRole('row', { name: /P_1/ });
    expect(row).toHaveTextContent('Resource: database (aws), API');
    expect(row).toHaveTextContent('High');
    expect(row).toHaveTextContent('Enabled');
    await userEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(await screen.findByRole('row', { name: /P_51/ })).toBeVisible();
    expect(api.listPolicies).toHaveBeenLastCalledWith({
      limit: 50,
      offset: 50,
    });
  });

  it('has no import for others than admins', async () => {
    render({}, { isAdmin: false });
    expect(await screen.findByText('There are no policies yet.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'New policy' })).toBeNull();
  });

  it('says why it could not get them', async () => {
    render({
      listPolicies: async () => {
        throw await failure(500);
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('It broke');
  });
});

describe('filters', () => {
  const lastQuery = (api: ReturnType<typeof render>) =>
    api.listPolicies.mock.lastCall![0];

  it('are taken from the URL', async () => {
    const api = render(
      {},
      {
        path: '/security/policies?q=back&category=Storage&severity=high&severity=low&state=draft&kind=Resource&type=database&vendor=aws&offset=50',
      },
    );
    expect(
      await screen.findByText('No policies match these filters.'),
    ).toBeVisible();
    expect(lastQuery(api)).toEqual({
      q: 'back',
      category: ['Storage'],
      severity: ['high'],
      state: ['draft'],
      targetKind: 'Resource',
      targetType: 'database',
      targetVendor: 'aws',
      limit: 50,
      offset: 50,
    });
    await userEvent.click(
      screen.getByRole('button', { name: 'Clear filters' }),
    );
    await waitFor(() =>
      expect(lastQuery(api)).toEqual({ limit: 50, offset: 0 }),
    );
  });

  it('ignore values that do not exist', async () => {
    const api = render(
      {},
      { path: '/security/policies?severity=worst&state=x&kind=User&offset=-1' },
    );
    expect(await screen.findByText(/^There are no policies/)).toBeVisible();
    expect(lastQuery(api)).toEqual({ limit: 50, offset: 0 });
  });

  it('search once the user stops typing, from the first page', async () => {
    const api = render(
      { listPolicyCategories: async () => ['Access', 'Storage'] },
      { path: '/security/policies?offset=50' },
    );
    await userEvent.type(await screen.findByLabelText('Search'), 'back');
    await waitFor(() =>
      expect(lastQuery(api)).toEqual({ q: 'back', limit: 50, offset: 0 }),
    );
    expect(api.listPolicies).not.toHaveBeenCalledWith(
      expect.objectContaining({ q: 'b' }),
    );

    await userEvent.click(screen.getByRole('button', { name: /Category/ }));
    await userEvent.click(
      await screen.findByRole('option', { name: 'Access' }),
    );
    await waitFor(() =>
      expect(lastQuery(api)).toMatchObject({
        q: 'back',
        category: ['Access'],
      }),
    );
  });
});

describe('import dialog', () => {
  it('shows what a file does, then imports it and lists the policies', async () => {
    const items = [item('A', 'create'), item('B', 'unchanged')];
    const api = render({
      importPolicies: async ({ dryRun }) =>
        resultOf(items, { applied: !dryRun }),
    });
    const dialog = await chooseFile('some: text');
    expect(await dialog.findByText('1 to create, 1 unchanged')).toBeVisible();
    expect(api.importPolicies).toHaveBeenLastCalledWith({
      bundle: 'some: text',
      dryRun: true,
    });
    expect(dialog.getByRole('row', { name: /Name of A/ })).toBeVisible();
    expect(dialog.queryByRole('row', { name: /Name of B/ })).toBeNull();

    await userEvent.click(
      dialog.getByRole('button', { name: 'Import 1 policy' }),
    );
    expect(await dialog.findByText('The file is imported')).toBeVisible();
    expect(api.importPolicies).toHaveBeenLastCalledWith({
      bundle: 'some: text',
      overwrite: [],
      keep: [],
      overwriteFrameworks: [],
      keepFrameworks: [],
      comment: 'Imported from policies.yaml',
    });
    await waitFor(() => expect(api.listPolicies).toHaveBeenCalledTimes(2));
    await userEvent.click(dialog.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks about each policy that was edited', async () => {
    const items = [
      item('A', 'update'),
      item('B', 'conflict'),
      item('C', 'conflict'),
    ];
    const api = render({
      importPolicies: async ({ dryRun }) =>
        resultOf(items, { applied: !dryRun }),
    });
    const dialog = await chooseFile();
    const row = await dialog.findByRole('row', { name: /Name of B/ });
    expect(row).toHaveTextContent('Undoes edits of severity');
    expect(dialog.queryByRole('button', { name: /^Import/ })).toBeNull();

    await userEvent.click(dialog.getByRole('button', { name: 'Keep all' }));
    expect(
      dialog.getByRole('button', { name: 'Import 1 policy' }),
    ).toBeVisible();
    await userEvent.click(
      within(
        dialog.getByRole('radiogroup', { name: 'What to do with B' }),
      ).getByRole('radio', { name: 'Overwrite' }),
    );
    await userEvent.click(
      dialog.getByRole('button', { name: 'Import 2 policies' }),
    );
    await waitFor(() =>
      expect(api.importPolicies).toHaveBeenLastCalledWith(
        expect.objectContaining({
          overwrite: [{ id: 'B', revision: 4 }],
          keep: ['C'],
        }),
      ),
    );
  });

  it('imports frameworks too, and asks about each by itself', async () => {
    const api = render({
      importPolicies: async ({ dryRun }) =>
        resultOf([item('A', 'conflict')], {
          applied: !dryRun,
          frameworks: {
            summary: {
              create: 1,
              update: 0,
              unchanged: 0,
              kept: 0,
              retired: 0,
              conflict: 1,
            },
            // With the same ID as the policy.
            items: [item('A', 'conflict'), item('F', 'create')],
          },
        }),
    });
    const dialog = await chooseFile();
    expect(
      await dialog.findByText(
        'Policies: 1 edited here. Frameworks: 1 edited here, 1 to create.',
      ),
    ).toBeVisible();
    const [first, second] = dialog.getAllByRole('radiogroup');
    await userEvent.click(within(first).getByRole('radio', { name: /Keep/ }));
    expect(dialog.getByText(/1 left/)).toBeVisible();
    await userEvent.click(
      within(second).getByRole('radio', { name: 'Overwrite' }),
    );
    await userEvent.click(
      dialog.getByRole('button', { name: 'Import 2 frameworks' }),
    );
    await waitFor(() =>
      expect(api.importPolicies).toHaveBeenLastCalledWith(
        expect.objectContaining({
          overwrite: [],
          keep: ['A'],
          overwriteFrameworks: [{ id: 'A', revision: 4 }],
          keepFrameworks: [],
        }),
      ),
    );
  });

  it('asks again if a policy was edited in the meantime', async () => {
    render({
      importPolicies: async ({ dryRun }) =>
        resultOf([item('A', dryRun ? 'update' : 'conflict')]),
    });
    const dialog = await chooseFile();
    await userEvent.click(
      await dialog.findByRole('button', { name: 'Import 1 policy' }),
    );
    expect(await dialog.findByRole('alert')).toHaveTextContent(
      'Something was changed while you looked at this',
    );
    expect(dialog.getByText(/1 left/)).toBeVisible();
    expect(dialog.queryByRole('button', { name: /^Import/ })).toBeNull();
  });

  it('names the problems in a file, and does not import it', async () => {
    render({
      importPolicies: async () =>
        resultOf([item('A', 'create')], {
          errors: [
            {
              position: 2,
              id: 'B',
              field: 'severity',
              message: 'Invalid option',
            },
            { field: 'version', message: 'Must be 1' },
          ],
        }),
    });
    const dialog = await chooseFile();
    const alert = await dialog.findByRole('alert');
    expect(alert).toHaveTextContent('2 problems to fix in the file');
    expect(alert).toHaveTextContent('Policy B, severity: Invalid option');
    expect(alert).toHaveTextContent('version: Must be 1');
    expect(dialog.queryByRole('button', { name: /^Import/ })).toBeNull();
  });

  it('has nothing to import if nothing is different', async () => {
    render({
      importPolicies: async () => resultOf([item('A', 'unchanged')]),
    });
    const dialog = await chooseFile();
    expect(await dialog.findByText('1 unchanged')).toBeVisible();
    expect(dialog.queryByRole('button', { name: /^Import/ })).toBeNull();
  });
});
