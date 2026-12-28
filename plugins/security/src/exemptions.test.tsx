import { Entity } from '@backstage/catalog-model';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { AppRootWrapperBlueprint } from '@backstage/plugin-app-react';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import {
  EntityPosture,
  Exemption,
  Finding,
} from '@beverts312/backstage-plugin-security-common';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import securityPlugin from '.';
import { entityPosture, failure, mockApi } from './__testUtils__';
import { policy, renderPage } from './__testUtils__/renderPage';
import { SecurityApi, securityApiRef } from './api';
import { addDays, findExemption, toDateInput, toPeriod } from './exemptions';

const DB = 'resource:default/orders-db';
const inDays = (days: number) => addDays(new Date(), days);

const reference = {
  id: 'P_1',
  name: 'Backed up',
  category: 'Storage',
  severity: 'high' as const,
};

const exemption = (more: Partial<Exemption> = {}): Exemption => ({
  id: 'e1',
  entityRef: DB,
  policy: reference,
  reason: 'accepted-risk',
  state: 'requested',
  startsAt: new Date().toISOString(),
  endsAt: inDays(60).toISOString(),
  steps: [
    {
      action: 'request',
      authorRef: 'user:default/alice',
      comment: 'It has no data',
      createdAt: '2027-01-10T10:00:00Z',
    },
  ],
  ...more,
});

const button = (name: string) => screen.getByRole('button', { name });
const findDialog = async (name: string | RegExp) =>
  within(await screen.findByRole('dialog', { name }));

describe('exemptions page', () => {
  const PATH = '/security/exemptions';

  it('lists what counts or waits, and has the others in the URL', async () => {
    const user = userEvent.setup();
    const api = renderPage(
      {
        listExemptions: async () => ({
          items: [
            exemption({
              state: 'active',
              endsAt: new Date(Date.now() + 5.5 * 86_400_000).toISOString(),
            }),
            exemption({
              id: 'e2',
              policy: undefined,
              vulnerability: { id: 'CVE-1900-0001', summary: 'It is bad' },
              reason: 'false-positive',
            }),
          ],
          totalCount: 2,
        }),
      },
      { path: PATH },
    );
    const table = within(await screen.findByRole('grid'));
    const [, first, second] = table.getAllByRole('row');
    expect(first).toHaveTextContent('Backed up');
    expect(first).toHaveTextContent('In effect');
    expect(first).toHaveTextContent('In 5 days');
    expect(second).toHaveTextContent('CVE-1900-0001');
    expect(second).toHaveTextContent('It is bad');
    expect(second).toHaveTextContent('Waiting for a decision');
    expect(second).toHaveTextContent('False positive');
    expect(second).toHaveTextContent('by alice');
    expect(api.listExemptions).toHaveBeenLastCalledWith({
      state: ['requested', 'scheduled', 'active'],
      sort: 'ending',
      limit: 50,
      offset: 0,
    });

    await user.click(button('In effect or requested Show'));
    await user.click(
      await screen.findByRole('option', { name: 'Ending within 30 days' }),
    );
    await waitFor(() =>
      expect(api.listExemptions).toHaveBeenLastCalledWith({
        state: ['active'],
        sort: 'ending',
        endsBefore: expect.any(String),
        limit: 50,
        offset: 0,
      }),
    );
  });

  it.each([
    ['waiting', 'No requests are waiting for a decision.'],
    ['all', 'There are no exemptions yet.'],
    ['nonsense', 'No exemptions are in effect or requested.'],
  ])('says if there are none with ?show=%s', async (show, text) => {
    renderPage({}, { path: `${PATH}?show=${show}` });
    expect(await screen.findByText(text)).toBeVisible();
  });

  it('tells users without access from errors', async () => {
    renderPage(
      {
        listExemptions: async () => {
          throw await failure(403);
        },
      },
      { path: PATH },
    );
    expect(
      await screen.findByText('You may not see exemptions.'),
    ).toBeVisible();
  });

  it('lets an admin decide, with a reason', async () => {
    const user = userEvent.setup();
    const api = renderPage(
      {
        listExemptions: async () => ({ items: [exemption()], totalCount: 1 }),
        decideExemption: async () => exemption({ state: 'active' }),
      },
      { path: PATH },
    );
    await user.click(await screen.findByRole('button', { name: 'Backed up' }));
    const dialog = await findDialog('Exemption: Backed up');
    expect(dialog.getByText('It has no data')).toBeVisible();
    expect(dialog.getByRole('button', { name: 'Reject' })).toBeDisabled();
    const approve = dialog.getByRole('button', { name: 'Approve' });
    expect(approve).toBeDisabled();
    await user.type(dialog.getByRole('textbox', { name: /Why/ }), ' Fine ');
    await user.click(approve);
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(api.decideExemption).toHaveBeenCalledWith('e1', {
      decision: 'approve',
      comment: 'Fine',
    });
    expect(api.listExemptions).toHaveBeenCalledTimes(2);
  });

  it('keeps the dialog open if the decision is not saved', async () => {
    const user = userEvent.setup();
    renderPage(
      {
        listExemptions: async () => ({
          items: [exemption({ state: 'active' })],
          totalCount: 1,
        }),
        decideExemption: async () => {
          throw await failure(409);
        },
      },
      { path: PATH },
    );
    await user.click(await screen.findByRole('button', { name: 'Backed up' }));
    const dialog = await findDialog('Exemption: Backed up');
    await user.type(dialog.getByRole('textbox', { name: /Why/ }), 'Over');
    await user.click(dialog.getByRole('button', { name: 'Revoke' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('It broke');
    expect(dialog.getByRole('textbox', { name: /Why/ })).toHaveValue('Over');
  });

  it('only shows the history to others', async () => {
    const user = userEvent.setup();
    renderPage(
      {
        listExemptions: async () => ({ items: [exemption()], totalCount: 1 }),
      },
      { path: PATH, isAdmin: false },
    );
    await user.click(await screen.findByRole('button', { name: 'Backed up' }));
    const dialog = await findDialog('Exemption: Backed up');
    expect(dialog.getByText('It has no data')).toBeVisible();
    expect(dialog.queryByRole('textbox')).not.toBeInTheDocument();
    expect(
      dialog.getAllByRole('button').map(item => item.textContent),
    ).not.toContain('Approve');
  });

  it('extends one from the day after its last', async () => {
    const user = userEvent.setup();
    const last = new Date(`${toDateInput(inDays(10))}T23:59:59.999`);
    const api = renderPage(
      {
        listExemptions: async () => ({
          items: [exemption({ state: 'active', endsAt: last.toISOString() })],
          totalCount: 1,
        }),
        requestExemption: async () => exemption(),
      },
      { path: PATH },
    );
    await user.click(await screen.findByRole('button', { name: 'Backed up' }));
    await user.click(
      await screen.findByRole('button', { name: 'Request an extension' }),
    );
    const dialog = await findDialog('Request an exemption');
    expect(dialog.getByLabelText('First day')).toHaveValue(
      toDateInput(inDays(11)),
    );
    await user.click(dialog.getByRole('button', { name: /Reason/ }));
    await user.click(await screen.findByRole('option', { name: 'Other' }));
    await user.type(dialog.getByRole('textbox', { name: /Why/ }), 'More time');
    await user.click(dialog.getByRole('button', { name: 'Request' }));
    await waitFor(() =>
      expect(api.requestExemption).toHaveBeenCalledWith(
        expect.objectContaining({
          startsAt: new Date(last.getTime() + 1).toISOString(),
        }),
      ),
    );
  });
});

describe('entity tab', () => {
  const entity: Entity = {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: { name: 'orders-db', namespace: 'default' },
    spec: { type: 'database' },
  };
  const finding: Finding = {
    id: '1',
    type: 'policy',
    entityRef: DB,
    source: 'cloud-scanner',
    scope: 'config',
    message: 'Backups are off',
    severity: 'high',
    policy: reference,
    occurrences: 1,
    state: 'open',
    firstSeenAt: '2027-01-10T10:00:00Z',
    lastSeenAt: '2027-01-10T10:00:00Z',
  };
  const cve: Finding = {
    ...finding,
    id: '2',
    type: 'vulnerability',
    policy: undefined,
    vulnerability: { id: 'CVE-1900-0001', package: 'http' },
  };
  const postureWith = (status: 'fail' | 'exempt'): EntityPosture => ({
    ...entityPosture({
      policies: { [status]: 1 },
      lastScannedAt: '2027-01-10T10:00:00Z',
    }),
    policies: [{ policy: reference, status, checks: [] }],
  });

  function render(overrides: Partial<SecurityApi>, canRequest = true) {
    const api = mockApi({
      getEntityPosture: async () => postureWith('fail'),
      getPolicy: async id => policy(id),
      listFindings: async query => ({
        items: [query.type === 'policy' ? finding : cve],
        totalCount: 1,
      }),
      requestExemption: async () => exemption(),
      ...overrides,
    });
    renderTestApp({
      features: [
        catalogPlugin,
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
        [catalogApiRef, catalogApiMock({ entities: [entity] })],
        [
          permissionApiRef,
          {
            authorize: async () => ({
              result: canRequest ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
            }),
          },
        ],
      ],
      initialRouteEntries: ['/catalog/default/resource/orders-db/security'],
    } as Parameters<typeof renderTestApp>[0]);
    return api;
  }
  const findRegion = async (name: string) =>
    within(await screen.findByRole('region', { name }));

  it('requests one for a CVE, and shows that right away', async () => {
    const user = userEvent.setup();
    let made: Exemption[] = [];
    const api = render({
      listExemptions: async () => ({ items: made, totalCount: made.length }),
      requestExemption: async () => {
        made = [
          exemption({
            policy: undefined,
            vulnerability: { id: 'CVE-1900-0001' },
          }),
        ];
        return made[0];
      },
    });
    const cves = await findRegion('CVEs');
    await user.click(
      await cves.findByRole('button', {
        name: 'Request an exemption for CVE-1900-0001',
      }),
    );
    const dialog = await findDialog('Request an exemption');
    const send = dialog.getByRole('button', { name: 'Request' });
    expect(send).toBeDisabled();
    await user.click(dialog.getByRole('button', { name: /Reason/ }));
    await user.click(
      await screen.findByRole('option', { name: 'False positive' }),
    );
    await user.type(dialog.getByRole('textbox', { name: /Why/ }), 'Not used');

    const last = dialog.getByLabelText('Last day');
    fireEvent.change(last, { target: { value: toDateInput(inDays(-1)) } });
    expect(dialog.getByRole('alert')).toHaveTextContent('last day');
    expect(send).toBeDisabled();
    const endsOn = toDateInput(inDays(14));
    fireEvent.change(last, { target: { value: endsOn } });
    await user.click(send);

    expect(await cves.findByText('Requested')).toBeVisible();
    expect(api.requestExemption).toHaveBeenCalledWith({
      entityRef: DB,
      vulnerabilityId: 'CVE-1900-0001',
      reason: 'false-positive',
      comment: 'Not used',
      endsAt: new Date(`${endsOn}T23:59:59.999`).toISOString(),
    });
    const exemptions = await findRegion('Exemptions');
    expect(
      exemptions.getByRole('button', { name: 'CVE-1900-0001' }),
    ).toBeVisible();
    expect(
      exemptions.queryByRole('columnheader', { name: 'Entity' }),
    ).not.toBeInTheDocument();
  });

  it('requests one from a failing policy', async () => {
    const user = userEvent.setup();
    const api = render({
      requestExemption: async () => {
        throw await failure(400);
      },
    });
    const policies = await findRegion('Policies');
    await user.click(policies.getByRole('button', { name: 'Backed up' }));
    await user.click(
      await screen.findByRole('button', { name: 'Request an exemption' }),
    );
    const dialog = await findDialog('Request an exemption');
    await user.click(dialog.getByRole('button', { name: /Reason/ }));
    await user.click(
      await screen.findByRole('option', { name: 'Proof of concept' }),
    );
    await user.type(dialog.getByRole('textbox', { name: /Why/ }), 'A demo');
    await user.click(dialog.getByRole('button', { name: 'Request' }));
    // What was typed stays.
    expect(await dialog.findByRole('alert')).toHaveTextContent('It broke');
    expect(dialog.getByRole('textbox', { name: /Why/ })).toHaveValue('A demo');
    expect(api.requestExemption).toHaveBeenCalledWith(
      expect.objectContaining({ policyId: 'P_1' }),
    );
  });

  it('updates the compliance after a decision, without losing the page', async () => {
    const user = userEvent.setup();
    let isApproved = false;
    render({
      getEntityPosture: async () => postureWith(isApproved ? 'exempt' : 'fail'),
      listExemptions: async () => ({
        items: [exemption({ state: isApproved ? 'active' : 'requested' })],
        totalCount: 1,
      }),
      decideExemption: async () => {
        isApproved = true;
        return exemption({ state: 'active' });
      },
    });
    const summary = await findRegion('Summary');
    expect(summary.getByText('Not compliant')).toBeVisible();
    const exemptions = await findRegion('Exemptions');
    await user.click(
      await exemptions.findByRole('button', { name: 'Backed up' }),
    );
    const dialog = await findDialog('Exemption: Backed up');
    await user.type(dialog.getByRole('textbox', { name: /Why/ }), 'Fine');
    await user.click(dialog.getByRole('button', { name: 'Approve' }));
    expect(await summary.findByText('Compliant')).toBeVisible();
    expect(
      (await findRegion('Policies')).getByText('Exempt'),
    ).toBeInTheDocument();
  });

  it('shows what is exempt, and no buttons to those who may not', async () => {
    const until = inDays(20).toISOString();
    render(
      {
        listFindings: async query => ({
          items: [
            query.type === 'policy' ? { ...finding, exemptUntil: until } : cve,
          ],
          totalCount: 1,
        }),
      },
      false,
    );
    const findings = await findRegion('Open findings');
    expect(await findings.findByText(/^Exempt until/)).toBeVisible();
    const cves = await findRegion('CVEs');
    expect(await cves.findByText('None')).toBeVisible();
    expect(cves.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('helpers', () => {
  it('finds the exemption that counts first', () => {
    const items = [
      exemption({ id: 'other', entityRef: 'resource:default/x' }),
      exemption({ id: 'cve', policy: undefined, vulnerability: { id: 'P_1' } }),
      exemption({ id: 'waits' }),
      exemption({ id: 'counts', state: 'active' }),
    ];
    const find = (list: Exemption[]) =>
      findExemption(list, { entityRef: DB, policy: reference })?.id;
    expect(find(items)).toBe('counts');
    expect(find(items.slice(0, 3))).toBe('waits');
    expect(find(items.slice(0, 2))).toBe(undefined);
  });

  it('counts both days in full, and starts now if that is today', () => {
    const now = new Date('2027-01-15T12:00:00');
    expect(
      toPeriod({ startsOn: '2027-01-15', endsOn: '2027-01-15' }, now),
    ).toEqual({ endsAt: new Date('2027-01-15T23:59:59.999').toISOString() });
    expect(
      toPeriod({ startsOn: '2027-01-16', endsOn: '2027-01-17' }, now),
    ).toMatchObject({
      startsAt: new Date('2027-01-16T00:00:00').toISOString(),
    });
  });
});
