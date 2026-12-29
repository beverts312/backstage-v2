import {
  ControlStatusCounts,
  Framework,
  FrameworkPosture,
  FrameworkSummary,
} from '@beverts312/backstage-plugin-security-common';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { failure } from './__testUtils__';
import { policy, renderPage } from './__testUtils__/renderPage';
import { describeEntities } from './frameworks';

const LIST = '/security/frameworks';
const PATH = `${LIST}/FW`;

const meta = {
  id: 'FW',
  name: 'Example',
  version: '2',
  revision: 3,
  createdBy: 'user:default/ada',
  createdAt: '2027-01-10T10:00:00Z',
  updatedBy: 'user:default/ada',
  updatedAt: '2027-01-10T10:00:00Z',
};

const entry: FrameworkSummary = { ...meta, controlCount: 3, coveredCount: 2 };

const framework: Framework = {
  ...meta,
  description: 'Our **own**.',
  controls: [
    {
      id: 'A.1',
      name: 'Backups',
      description: '',
      policies: [
        { id: 'P_1', name: 'Backed up', severity: 'high', state: 'enabled' },
        { id: 'P_2', name: 'Restored', severity: 'high', state: 'draft' },
      ],
    },
    {
      id: 'A.2',
      name: 'Encryption',
      description: '',
      policies: [
        { id: 'P_3', name: 'Encrypted', severity: 'high', state: 'enabled' },
      ],
    },
    { id: 'A.3', name: 'Offices', description: '', policies: [] },
  ],
};

const none = {
  pass: 0,
  fail: 0,
  exempt: 0,
  error: 0,
  stale: 0,
  notEvaluated: 0,
};

const posture: FrameworkPosture = {
  isLimited: false,
  controls: [
    { controlId: 'A.1', status: 'failing' },
    { controlId: 'A.2', status: 'not-evaluated' },
    { controlId: 'A.3', status: 'not-covered' },
  ],
  policies: [
    { policyId: 'P_1', entities: { ...none, pass: 3, fail: 2 } },
    { policyId: 'P_3', entities: { ...none, notEvaluated: 1 } },
  ],
};

const counts: ControlStatusCounts = {
  passing: 0,
  failing: 1,
  incomplete: 0,
  notEvaluated: 1,
  notCovered: 1,
  notApplicable: 0,
};

const forbidden = async () => {
  throw await failure(403);
};
const button = (name: string) => screen.getByRole('button', { name });
const link = (name: string | RegExp) => screen.getByRole('link', { name });
const one = {
  getFramework: async () => framework,
  getFrameworkPosture: async () => posture,
};

describe('frameworks page', () => {
  it('counts controls by status, with links to them', async () => {
    renderPage(
      {
        listFrameworks: async () => [entry],
        listFrameworkPostures: async () => ({
          isLimited: true,
          items: [{ frameworkId: 'FW', controls: counts }],
        }),
      },
      { path: LIST },
    );
    expect(
      await screen.findByRole('link', { name: 'Example' }),
    ).toHaveAttribute('href', PATH);
    expect(link('Failing: 1')).toHaveAttribute(
      'href',
      `${PATH}?status=failing`,
    );
    expect(link('Not covered: 1')).toBeVisible();
    expect(screen.queryByRole('link', { name: /Passing/ })).toBeNull();
    expect(screen.getByText('This is not an audit result')).toBeVisible();
    expect(screen.getByText(/whose findings you may see/)).toBeVisible();
  });

  it('has no statuses for those who may not see findings', async () => {
    renderPage(
      {
        listFrameworks: async () => [entry],
        listFrameworkPostures: forbidden,
      },
      { path: LIST, isAdmin: false },
    );
    expect(await screen.findByText(/You may not see findings/)).toBeVisible();
    expect(
      screen.getAllByRole('columnheader').map(cell => cell.textContent),
    ).toEqual(['Framework', 'Controls']);
    expect(screen.queryByRole('link', { name: 'New framework' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
  });

  it('says if there are none, or why it could not get them', async () => {
    renderPage({}, { path: LIST });
    expect(
      await screen.findByText(/There are no frameworks yet/),
    ).toBeVisible();
  });

  it('says why it could not get them', async () => {
    renderPage(
      {
        listFrameworkPostures: async () => {
          throw await failure(500);
        },
      },
      { path: LIST },
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('It broke');
  });
});

describe('framework page', () => {
  it('has the status of each control, and how its policies do', async () => {
    renderPage(one, { path: PATH });
    const failing = await screen.findByRole('row', { name: /A\.1/ });
    expect(failing).toHaveTextContent('Failing');
    expect(failing).toHaveTextContent('Of 5 entities: 2 fail, 3 pass');
    expect(failing).toHaveTextContent("Draft, so it doesn't count");
    expect(
      within(failing).getByRole('link', { name: 'Backed up' }),
    ).toHaveAttribute('href', '/security/policies/P_1');
    const unknown = screen.getByRole('row', { name: /A\.2/ });
    expect(unknown).toHaveTextContent('Not evaluated');
    expect(unknown).toHaveTextContent('No results for 1 entity');
    const uncovered = screen.getByRole('row', { name: /A\.3/ });
    expect(uncovered).toHaveTextContent('Not covered');
    expect(screen.getByText('This is not an audit result')).toBeVisible();
    screen
      .getAllByRole('row')
      .forEach(row => expect(row).not.toHaveTextContent('Passing'));
  });

  it('only has the controls with the status in the URL', async () => {
    renderPage(one, { path: `${PATH}?status=not-covered` });
    expect(await screen.findByRole('row', { name: /A\.3/ })).toBeVisible();
    expect(screen.getAllByRole('row')).toHaveLength(2);
  });

  it('can have no control with a status', async () => {
    renderPage(one, { path: `${PATH}?status=passing` });
    expect(
      await screen.findByText('No controls match these filters.'),
    ).toBeVisible();
    await userEvent.click(button('Clear filters'));
    expect(screen.getAllByRole('row')).toHaveLength(4);
  });

  it('has the controls for those who may not see findings', async () => {
    renderPage(
      { ...one, getFrameworkPosture: forbidden },
      { path: `${PATH}?status=failing`, isAdmin: false },
    );
    expect(await screen.findByText(/You may not see findings/)).toBeVisible();
    expect(screen.getAllByRole('row')).toHaveLength(4);
    expect(screen.queryByRole('columnheader', { name: 'Status' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('asks before it is deleted', async () => {
    const api = renderPage(
      { ...one, deleteFramework: async () => {} },
      { path: PATH },
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText(/its 3 controls/)).toBeVisible();
    expect(api.deleteFramework).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }));
    expect(
      await screen.findByText(/There are no frameworks yet/),
    ).toBeVisible();
    expect(api.deleteFramework).toHaveBeenCalledWith('FW', 3);
  });
});

describe('framework editor', () => {
  it('creates a framework with a control and its policy', async () => {
    const api = renderPage(
      {
        ...one,
        createFramework: async () => framework,
        listPolicies: async () => ({
          items: [policy('P_1')],
          totalCount: 1,
        }),
      },
      { path: '/security/new-framework' },
    );
    await userEvent.type(await screen.findByLabelText(/^Name/), 'Example');
    await userEvent.click(button('Create'));
    expect(screen.getByRole('alert')).toBeVisible();
    await userEvent.type(screen.getByLabelText(/^ID/), 'FW');

    await userEvent.click(button('Add a control'));
    const dialog = within(await screen.findByRole('dialog'));
    await userEvent.click(dialog.getByRole('button', { name: 'Add control' }));
    expect(dialog.getAllByRole('alert')).toHaveLength(2);
    await userEvent.type(dialog.getByLabelText(/^ID/), 'A.1');
    await userEvent.type(dialog.getByLabelText(/^Name/), 'Backups');
    await userEvent.click(dialog.getByRole('combobox', { name: 'Policy' }));
    await userEvent.click(
      await screen.findByRole('option', { name: /Name of P_1/ }),
    );
    expect(api.listPolicies).toHaveBeenLastCalledWith({
      state: ['enabled', 'disabled', 'draft'],
      limit: 50,
    });
    await userEvent.click(dialog.getByRole('button', { name: 'Add policy' }));
    expect(
      dialog.getByRole('button', { name: 'Remove Name of P_1' }),
    ).toBeVisible();
    expect(dialog.getByRole('combobox', { name: 'Policy' })).toHaveValue('');
    await userEvent.click(dialog.getByRole('button', { name: 'Add control' }));

    expect(await screen.findByRole('row', { name: /A\.1/ })).toHaveTextContent(
      'Name of P_1',
    );
    await userEvent.click(button('Create'));
    await screen.findByText('This is not an audit result');
    expect(api.createFramework).toHaveBeenCalledWith({
      id: 'FW',
      framework: {
        name: 'Example',
        description: '',
        controls: [
          { id: 'A.1', name: 'Backups', description: '', policies: ['P_1'] },
        ],
      },
    });
  });

  it('edits and removes controls, based on the revision it has', async () => {
    const api = renderPage(
      {
        ...one,
        updateFramework: async () => {
          throw await failure(409);
        },
      },
      { path: `${PATH}/edit` },
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Remove A.3' }),
    );
    await userEvent.click(button('Edit A.1'));
    const dialog = within(await screen.findByRole('dialog'));
    const id = dialog.getByLabelText(/^ID/);
    await userEvent.clear(id);
    await userEvent.type(id, 'a.2');
    await userEvent.click(dialog.getByRole('button', { name: 'Done' }));
    expect(dialog.getByRole('alert')).toHaveTextContent(
      'Another control has this ID',
    );
    await userEvent.clear(id);
    await userEvent.type(id, 'A.10');
    await userEvent.click(
      dialog.getByRole('button', { name: 'Remove Restored' }),
    );
    await userEvent.click(dialog.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await userEvent.click(button('Save'));
    expect(await screen.findByRole('alert')).toHaveTextContent('It broke');
    const [, request] = api.updateFramework.mock.lastCall!;
    expect(request.baseRevision).toBe(3);
    expect(request.framework.controls.map(c => [c.id, ...c.policies])).toEqual([
      ['A.2', 'P_3'],
      ['A.10', 'P_1'],
    ]);
  });

  it('is only for admins', async () => {
    renderPage(one, { path: `${PATH}/edit`, isAdmin: false });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You may not edit frameworks',
    );
  });
});

it('shows on a policy which controls it supports', async () => {
  renderPage(
    {
      getPolicy: async id => policy(id),
      listPolicyControls: async () => [
        {
          frameworkId: 'FW',
          frameworkName: 'Example',
          frameworkVersion: '2',
          controlId: 'A.1',
          controlName: 'Backups',
        },
      ],
    },
    { path: '/security/policies/P_1' },
  );
  const controls = within(
    await screen.findByRole('region', { name: 'Controls' }),
  );
  expect(await controls.findByText(/A\.1: Backups/)).toBeVisible();
  expect(controls.getByRole('link', { name: 'Example 2' })).toHaveAttribute(
    'href',
    PATH,
  );
});

it('describes how a policy does', () => {
  expect(describeEntities(none)).toBe('Applies to no entities');
  expect(describeEntities(none, true)).toBe(
    'Applies to no entities that you may see',
  );
  expect(describeEntities({ ...none, notEvaluated: 2 })).toBe(
    'No results for 2 entities',
  );
  expect(describeEntities({ ...none, pass: 1, stale: 1, exempt: 2 })).toBe(
    'Of 4 entities: 1 out of date, 2 exempt, 1 pass',
  );
});
