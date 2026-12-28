import {
  Finding,
  PolicyRevision,
} from '@beverts312/backstage-plugin-security-common';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { failure } from './__testUtils__';
import { policy, renderPage } from './__testUtils__/renderPage';
import { LEAVE_MESSAGE } from './useUnsavedChangesGuard';

const PATH = '/security/policies/P_1';

const findRegion = async (name: string) =>
  within(await screen.findByRole('region', { name }));
const button = (name: string) => screen.getByRole('button', { name });

const finding: Finding = {
  id: '1',
  type: 'policy',
  entityRef: 'resource:default/orders-db',
  source: 'cloud-scanner',
  scope: 'config',
  message: 'Backups are off',
  severity: 'high',
  occurrences: 1,
  state: 'open',
  firstSeenAt: '2027-01-10T10:00:00Z',
  lastSeenAt: '2027-01-10T10:00:00Z',
};

const revision = (
  number: number,
  more: Partial<PolicyRevision['snapshot']['content']> = {},
  state: PolicyRevision['snapshot']['state'] = 'enabled',
): PolicyRevision => {
  const { name, category, severity, description, remediation } = policy('P_1');
  const { targets, aliases } = policy('P_1');
  return {
    revision: number,
    authorRef: 'user:default/bob',
    comment: `Reason ${number}`,
    createdAt: '2027-01-10T10:00:00Z',
    snapshot: {
      state,
      content: {
        name,
        category,
        severity,
        description,
        remediation,
        targets,
        aliases,
        ...more,
      },
    },
  };
};

describe('policy page', () => {
  it('has what it requires, and where it fails', async () => {
    const api = renderPage(
      {
        getPolicy: async id => policy(id, { aliases: ['scan/1'] }),
        listFindings: async () => ({ items: [finding], totalCount: 1 }),
      },
      { path: PATH },
    );
    const about = await findRegion('About');
    expect(about.getByText('scan/1')).toBeVisible();
    expect(about.getByText('must').tagName).toBe('STRONG');
    expect(about.getByText('Fix it.')).toBeVisible();

    const failures = await findRegion('Where it fails');
    expect(await failures.findByText('Backups are off')).toBeVisible();
    expect(failures.getByRole('link', { name: /orders-db/ })).toHaveAttribute(
      'href',
      '/catalog/default/resource/orders-db',
    );
    expect(api.listFindings).toHaveBeenCalledWith({
      type: 'policy',
      policyId: 'P_1',
      limit: 20,
      offset: 0,
    });
  });

  it('sanitizes the Markdown', async () => {
    renderPage(
      {
        getPolicy: async id =>
          policy(id, {
            description:
              'Text <script>alert(1)</script><img src="x" onerror="alert(1)"> [bad](javascript:alert(1))',
            remediation: '<iframe src="https://example.com"></iframe> Done',
          }),
      },
      { path: PATH },
    );
    const about = await screen.findByRole('region', { name: 'About' });
    expect(await within(about).findByText(/Done/)).toBeVisible();
    expect(about.querySelector('script, iframe, [onerror]')).toBeNull();
    expect(about.innerHTML).not.toMatch(/javascript:/);
  });

  it('says that it only knows of entities the user may see', async () => {
    renderPage({ getPolicy: async id => policy(id) }, { path: PATH });
    const failures = await findRegion('Where it fails');
    expect(
      await failures.findByText(
        'No failures were reported on entities that you may see.',
      ),
    ).toBeVisible();
  });

  it('works for users who may not see any findings', async () => {
    renderPage(
      {
        getPolicy: async id => policy(id),
        listFindings: async () => {
          throw await failure(403);
        },
      },
      { path: PATH, isAdmin: false },
    );
    const failures = await findRegion('Where it fails');
    expect(
      await failures.findByText('You may not see findings.'),
    ).toBeVisible();
    for (const name of ['Edit', 'Disable', 'Retire']) {
      expect(screen.queryByText(name)).toBeNull();
    }
  });

  it('does not list failures of a policy that is not enabled', async () => {
    const api = renderPage(
      { getPolicy: async id => policy(id, { state: 'draft' }) },
      { path: PATH },
    );
    const failures = await findRegion('Where it fails');
    expect(failures.getByText(/^Failures are only listed/)).toBeVisible();
    expect(api.listFindings).not.toHaveBeenCalled();
  });

  it('shows who changed what, and how it was', async () => {
    renderPage(
      {
        getPolicy: async id => policy(id),
        listPolicyRevisions: async () => ({
          items: [
            revision(3, { severity: 'critical', description: 'New' }),
            revision(2),
            revision(1, {}, 'draft'),
          ],
          totalCount: 3,
        }),
      },
      { path: PATH },
    );
    const history = await findRegion('History');
    const [, third, second, first] = await waitFor(() => {
      const rows = history.getAllByRole('row');
      expect(rows).toHaveLength(4);
      return rows;
    });
    expect(third).toHaveTextContent('Severity: High → Critical');
    expect(third).toHaveTextContent('What it requires');
    expect(third).not.toHaveTextContent('How to fix it');
    expect(third).toHaveTextContent('Reason 3');
    expect(second).toHaveTextContent('State: Draft → Enabled');
    expect(first).toHaveTextContent('Created');

    await userEvent.click(button('View revision 3'));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('New')).toBeVisible();
    expect(dialog.getByText('Critical')).toBeVisible();
  });

  it('knows what the last revision of a page changed', async () => {
    renderPage(
      {
        getPolicy: async id => policy(id),
        listPolicyRevisions: async () => ({
          items: Array.from({ length: 11 }, (_, i) =>
            revision(12 - i, { name: `Name ${12 - i}` }),
          ),
          totalCount: 12,
        }),
      },
      { path: PATH },
    );
    const history = await findRegion('History');
    expect(await history.findByText('Name: Name 2 → Name 3')).toBeVisible();
    expect(history.getAllByRole('row')).toHaveLength(11);
    expect(history.queryByText('Created')).toBeNull();
  });

  it('changes the state, after saying what that means', async () => {
    let state: 'enabled' | 'retired' = 'enabled';
    const api = renderPage(
      {
        getPolicy: async id => policy(id, { state, revision: 7 }),
        changePolicyState: async () => {
          state = 'retired';
          return policy('P_1', { state });
        },
      },
      { path: PATH },
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Retire' }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText(/takes no new results/)).toBeVisible();
    expect(api.changePolicyState).not.toHaveBeenCalled();
    await userEvent.type(dialog.getByLabelText('Why'), 'Replaced');
    await userEvent.click(dialog.getByRole('button', { name: 'Retire' }));

    expect(
      await screen.findByRole('button', { name: 'Bring back' }),
    ).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
    expect(api.changePolicyState).toHaveBeenCalledWith('P_1', {
      state: 'retired',
      baseRevision: 7,
      comment: 'Replaced',
    });
  });

  it('says why the state could not be changed', async () => {
    renderPage(
      {
        getPolicy: async id => policy(id),
        changePolicyState: async () => {
          throw await failure(409);
        },
      },
      { path: PATH },
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Disable' }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    await userEvent.click(dialog.getByRole('button', { name: 'Disable' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('It broke');
  });
});

describe('policy editor', () => {
  const fill = async (label: string, text: string) => {
    const field = await screen.findByRole('textbox', {
      name: new RegExp(`^${label}`),
    });
    await userEvent.clear(field);
    await userEvent.type(field, text);
  };

  it('creates a draft once every field is right', async () => {
    const api = renderPage(
      { createPolicy: async ({ id }) => policy(id, { state: 'draft' }) },
      { path: '/security/new-policy' },
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Create draft' }),
    );
    expect(await screen.findByText('Choose a severity')).toBeVisible();
    expect(api.createPolicy).not.toHaveBeenCalled();

    await fill('Name', 'Private');
    await fill('ID', 'P_9');
    await fill('Category', 'Access');
    await fill('What it requires', 'Nobody else.');
    await userEvent.click(screen.getByRole('button', { name: /Severity/ }));
    await userEvent.click(await screen.findByRole('option', { name: 'Low' }));
    await fill('Type', 'Bucket');
    await fill('Vendor', 'aws');
    await userEvent.click(button('Add another'));
    await fill('Type 2', 'cache');
    await fill('Scanner IDs', 'scan/1{enter} {enter}scan/2');
    await fill('Why', 'First');
    await userEvent.click(button('Create draft'));

    await waitFor(() => expect(api.createPolicy).toHaveBeenCalled());
    expect(api.createPolicy).toHaveBeenCalledWith({
      id: 'P_9',
      policy: {
        name: 'Private',
        category: 'Access',
        severity: 'low',
        description: 'Nobody else.',
        remediation: '',
        targets: [
          { kind: 'Resource', type: 'bucket', vendor: 'aws' },
          { kind: 'Resource', type: 'cache' },
        ],
        aliases: ['scan/1', 'scan/2'],
      },
      comment: 'First',
    });
    await waitFor(() => expect(api.getPolicy).toHaveBeenCalledWith('P_9'));
  });

  it('edits a policy from its current revision', async () => {
    const api = renderPage(
      {
        getPolicy: async id => policy(id, { revision: 4 }),
        updatePolicy: async id => policy(id),
      },
      { path: `${PATH}/edit` },
    );
    await fill('Category', 'Access');
    expect(screen.queryByRole('textbox', { name: /^ID/ })).toBeNull();
    await userEvent.click(button('Save'));
    await waitFor(() =>
      expect(api.updatePolicy).toHaveBeenCalledWith('P_1', {
        policy: {
          name: 'Name of P_1',
          category: 'Access',
          severity: 'high',
          description: 'It **must**.',
          remediation: 'Fix it.',
          targets: [{ kind: 'Resource', type: 'database', vendor: 'aws' }],
          aliases: [],
        },
        baseRevision: 4,
      }),
    );
    expect(await screen.findByRole('region', { name: 'About' })).toBeVisible();
  });

  it('keeps what was typed if it could not be saved', async () => {
    renderPage(
      {
        getPolicy: async id => policy(id),
        updatePolicy: async () => {
          throw await failure(409);
        },
      },
      { path: `${PATH}/edit` },
    );
    await fill('Category', 'Access');
    await userEvent.click(button('Save'));
    expect(await screen.findByRole('alert')).toHaveTextContent('It broke');
    expect(screen.getByRole('textbox', { name: /^Category/ })).toHaveValue(
      'Access',
    );
  });

  it('asks before a link leaves with changes', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    renderPage({ getPolicy: async id => policy(id) }, { path: `${PATH}/edit` });
    await fill('Category', 'Access');
    await userEvent.click(
      screen.getByRole('link', { name: 'Back to the policy' }),
    );
    expect(confirm).toHaveBeenCalledWith(LEAVE_MESSAGE);
    expect(button('Save')).toBeVisible();
    confirm.mockRestore();
  });

  it.each([`${PATH}/edit`, '/security/new-policy'])(
    'is not at %s for others than admins',
    async path => {
      renderPage(
        { getPolicy: async id => policy(id) },
        { path, isAdmin: false },
      );
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'You may not edit policies',
      );
      expect(screen.queryByRole('textbox')).toBeNull();
    },
  );

  it('is not there for retired policies', async () => {
    renderPage(
      { getPolicy: async id => policy(id, { state: 'retired' }) },
      { path: `${PATH}/edit` },
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This policy is retired',
    );
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
