import { renderTestApp } from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import {
  PolicyImportItem,
  PolicyImportResult,
  PolicySummary,
} from '@beverts312/backstage-plugin-security-common';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { AppRootWrapperBlueprint } from '@backstage/plugin-app-react';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { failure, mockApi } from './__testUtils__';
import { SecurityApi, securityApiRef } from './api';
import securityPlugin from '.';

const policy = (id: string, more: Partial<PolicySummary> = {}) => ({
  id,
  name: `Name of ${id}`,
  category: 'Storage',
  severity: 'high' as const,
  targets: [{ kind: 'Resource' as const, type: 'database', vendor: 'aws' }],
  aliases: [],
  state: 'enabled' as const,
  revision: 1,
  createdBy: 'user:default/ada',
  createdAt: '2027-01-10T10:00:00Z',
  updatedBy: 'user:default/ada',
  updatedAt: '2027-01-10T10:00:00Z',
  ...more,
});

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
  const summary = {
    create: 0,
    update: 0,
    unchanged: 0,
    kept: 0,
    retired: 0,
    conflict: 0,
  };
  policies.forEach(({ action }) => summary[action]++);
  return { applied: false, summary, policies, errors: [], ...more };
}

function render(
  overrides: Partial<SecurityApi> = {},
  options: { isAdmin?: boolean; path?: string } = {},
) {
  const { isAdmin = true, path = '/security' } = options;
  const api = mockApi(overrides);
  renderTestApp({
    features: [
      securityPlugin,
      // Permission answers are cached by SWR, for all tests.
      createFrontendModule({
        pluginId: 'app',
        extensions: [
          AppRootWrapperBlueprint.make({
            params: {
              component: ({ children }) => (
                <SWRConfig value={{ provider: () => new Map() }}>
                  {children}
                </SWRConfig>
              ),
            },
          }),
        ],
      }),
    ],
    apis: [
      [securityApiRef, api],
      [catalogApiRef, catalogApiMock()],
      [
        permissionApiRef,
        {
          authorize: async () => ({
            result: isAdmin ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
          }),
        },
      ],
    ],
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
    initialRouteEntries: [path],
  } as Parameters<typeof renderTestApp>[0]);
  return api;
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
    expect(await dialog.findByText('The policies are imported')).toBeVisible();
    expect(api.importPolicies).toHaveBeenLastCalledWith({
      bundle: 'some: text',
      overwrite: [],
      keep: [],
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
      'Policies were changed while you looked at this',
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
