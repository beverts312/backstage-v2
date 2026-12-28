import { Entity } from '@backstage/catalog-model';
import { renderTestApp } from '@backstage/frontend-test-utils';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import {
  Finding,
  PolicyPosture,
  PolicySeverity,
  PolicyStatus,
} from '@beverts312/backstage-plugin-security-common';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { entityPosture, failure, mockApi, summary } from './__testUtils__';
import { SecurityApi, securityApiRef } from './api';
import securityPlugin from '.';

const SCANNED = '2027-01-10T10:00:00Z';

const entityOf = (kind: string, name: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name, namespace: 'default' },
  spec: { type: 'example' },
});
const database = entityOf('Resource', 'orders-db');
const system = entityOf('System', 'payments');

const policyWith = (
  status: PolicyStatus,
  severity: PolicySeverity,
  name: string,
): PolicyPosture => ({
  policy: { id: name.toUpperCase(), name, category: 'Storage', severity },
  status,
  checks:
    status === 'not-evaluated'
      ? []
      : [
          {
            source: 'cloud-scanner',
            scope: 'config',
            result: status === 'fail' ? 'fail' : 'pass',
            message: `${name} was looked at`,
            checkedAt: SCANNED,
            openFindings: status === 'fail' ? 1 : 0,
          },
        ],
});

const finding = (values: Partial<Finding>): Finding => ({
  id: '1',
  type: 'policy',
  entityRef: 'resource:default/orders-db',
  source: 'cloud-scanner',
  scope: 'config',
  severity: 'critical',
  occurrences: 1,
  state: 'open',
  firstSeenAt: SCANNED,
  lastSeenAt: SCANNED,
  ...values,
});

/** The real entity page, as that is what decides on tabs and cards. */
function render(
  entity: Entity,
  overrides: Partial<SecurityApi>,
  tab: 'overview' | 'security' = 'overview',
) {
  const api = mockApi(overrides);
  const path = `/catalog/default/${entity.kind.toLowerCase()}/${
    entity.metadata.name
  }`;
  renderTestApp({
    features: [catalogPlugin, securityPlugin],
    apis: [
      [securityApiRef, api],
      [catalogApiRef, catalogApiMock({ entities: [database, system] })],
    ],
    initialRouteEntries: [tab === 'overview' ? path : `${path}/security`],
  } as Parameters<typeof renderTestApp>[0]);
  return api;
}

/** The tab, and not the sidebar item. */
const queryTab = () =>
  screen
    .queryAllByRole('link', { name: 'Security' })
    .find(link => link.getAttribute('href')?.startsWith('/catalog/'));
const findTab = () =>
  waitFor(() => {
    const tab = queryTab();
    expect(tab).toBeDefined();
    return tab!;
  });
const findRegion = async (name: string) =>
  within(await screen.findByRole('region', { name }));
const texts = (rows: HTMLElement[]) =>
  rows.map(row => Array.from(row.children, cell => cell.textContent));

const failing = {
  ...entityPosture({
    policies: { fail: 1, pass: 1, stale: 1, notEvaluated: 2 },
    failing: { critical: 1 },
    vulnerabilities: { high: 2, unknown: 1 },
    lastScannedAt: SCANNED,
  }),
  policies: [
    policyWith('pass', 'critical', 'Encrypted'),
    policyWith('not-evaluated', 'low', 'Tagged'),
    policyWith('stale', 'medium', 'Private'),
    policyWith('not-evaluated', 'high', 'Patched'),
    policyWith('fail', 'critical', 'Backed up'),
  ],
};

describe('posture card', () => {
  it('has the compliance and numbers, and links to the tab', async () => {
    render(database, { getEntityPosture: async () => failing });
    const card = await findRegion('Security');
    expect(card.getByText('Not compliant')).toBeInTheDocument();
    expect(card.getByText('1 critical')).toBeInTheDocument();
    expect(
      card.getByText('1 out of date, 2 not evaluated'),
    ).toBeInTheDocument();
    expect(card.getByText('2 high, 1 of unknown severity')).toBeInTheDocument();
    expect(card.getByRole('link')).toHaveAttribute(
      'href',
      '/catalog/default/resource/orders-db/security',
    );
    expect(await findTab()).toBeInTheDocument();
  });

  it('counts the parts of a system, and says if some are hidden', async () => {
    const total = summary({ policies: { pass: 3 }, lastScannedAt: SCANNED });
    render(system, {
      getApplicationPosture: async () => ({
        summary: { ...total, compliance: 'incomplete' },
        hasHiddenParts: true,
        parts: [summary(), total],
      }),
    });
    const card = await findRegion('Security');
    expect(card.getByText('Not fully checked')).toBeInTheDocument();
    expect(card.getByText(/^Some parts/)).toBeInTheDocument();
    expect(card.getByText('3')).toBeInTheDocument();
  });

  it('does not say that there are no CVEs without a scan', async () => {
    render(database, {
      getEntityPosture: async () =>
        entityPosture({ policies: { notEvaluated: 1 } }),
    });
    const card = await findRegion('Security');
    expect(card.getByText('Not fully checked')).toBeInTheDocument();
    expect(card.getByText('Not scanned')).toBeInTheDocument();
  });

  it('says when the backend has a problem', async () => {
    render(database, {
      getEntityPosture: async () => {
        throw await failure(500);
      },
    });
    const card = await findRegion('Security');
    expect(card.getByRole('alert')).toHaveTextContent('It broke');
  });
});

it.each([
  ['nothing applies', async () => entityPosture()],
  [
    'the user may not see it',
    async () => {
      throw await failure(403);
    },
  ],
])('has no tab or card if %s', async (_, getEntityPosture) => {
  const api = render(database, { getEntityPosture });
  expect(await screen.findByRole('link', { name: 'Overview' })).toBeVisible();
  expect(await screen.findByText('About')).toBeInTheDocument();
  expect(queryTab()).toBeUndefined();
  expect(screen.queryByRole('region', { name: 'Security' })).toBeNull();
  expect(api.getEntityPosture).toHaveBeenCalledTimes(1);
});

describe('tab', () => {
  it('lists the policies, what needs attention first', async () => {
    render(database, { getEntityPosture: async () => failing }, 'security');
    const section = await findRegion('Policies');
    const [, ...rows] = section.getAllByRole('row');
    expect(texts(rows).map(row => row.slice(0, 3))).toEqual([
      ['Backed up', 'Fails', 'Critical'],
      ['Private', 'Out of date', 'Medium'],
      ['Patched', 'Not evaluated', 'High'],
      ['Tagged', 'Not evaluated', 'Low'],
      ['Encrypted', 'Passes', 'Critical'],
    ]);
    expect(
      screen.queryByRole('region', { name: 'Results by part' }),
    ).toBeNull();
  });

  it('opens a policy with how to fix it', async () => {
    const api = render(
      database,
      {
        getEntityPosture: async () => failing,
        getPolicy: async () =>
          ({
            description: 'Keep **daily** backups.',
            remediation: 'Turn them on. <img src="x" onerror="alert(1)">',
          } as any),
      },
      'security',
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Backed up' }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    expect(await dialog.findByText('daily')).toHaveProperty(
      'tagName',
      'STRONG',
    );
    expect(dialog.getByText(/^Turn them on/)).toBeInTheDocument();
    // Policies can have HTML, but none that runs.
    expect(dialog.getByRole('img')).not.toHaveAttribute('onerror');
    expect(dialog.getByText(/cloud-scanner \(config\): failed/)).toBeVisible();
    expect(dialog.getByText('Backed up was looked at')).toBeInTheDocument();
    expect(api.getPolicy).toHaveBeenCalledWith('BACKED UP');
  });

  it('lists findings and CVEs, a page at a time', async () => {
    const api = render(
      database,
      {
        getEntityPosture: async () => failing,
        listFindings: async ({ type, offset }) =>
          type === 'policy'
            ? {
                totalCount: 21,
                items: [finding({ message: `Finding ${offset}` })],
              }
            : {
                totalCount: 1,
                items: [
                  finding({
                    type,
                    severity: 'high',
                    vulnerability: {
                      id: 'CVE-1900-0001',
                      package: 'example-http',
                      installed: '2.3.0',
                    },
                  }),
                ],
              },
      },
      'security',
    );
    const findings = await findRegion('Open findings');
    expect(await findings.findByText('Finding 0')).toBeInTheDocument();
    await userEvent.click(findings.getByRole('button', { name: /next/i }));
    expect(await findings.findByText('Finding 20')).toBeInTheDocument();
    expect(api.listFindings).toHaveBeenLastCalledWith({
      type: 'policy',
      state: 'open',
      sort: 'severity',
      limit: 20,
      offset: 20,
      entityRef: 'resource:default/orders-db',
    });

    const vulnerabilities = await findRegion('CVEs');
    expect(await vulnerabilities.findByText('CVE-1900-0001')).toBeVisible();
    expect(vulnerabilities.getByText('example-http 2.3.0')).toBeVisible();
    expect(vulnerabilities.getByText('No known fix')).toBeVisible();
  });

  it('has the results and findings of the parts of a system', async () => {
    const own = summary({ entityRef: 'system:default/payments' });
    const part = summary({
      entityRef: 'resource:default/orders-db',
      policies: { fail: 1 },
      failing: { critical: 1 },
      lastScannedAt: SCANNED,
    });
    const api = render(
      system,
      {
        getApplicationPosture: async () => ({
          summary: { ...part, entityRef: own.entityRef },
          hasHiddenParts: true,
          parts: [own, part],
        }),
      },
      'security',
    );
    const section = await findRegion('Results by part');
    const [, ...rows] = section.getAllByRole('row');
    expect(texts(rows).map(row => row.slice(1, 4))).toEqual([
      ['No policies apply', '–', 'Not scanned'],
      ['Not compliant', '1 critical', 'None'],
    ]);
    expect(section.getByText('Some parts are not shown')).toBeVisible();
    expect(section.getByRole('link')).toHaveAttribute(
      'href',
      '/catalog/default/resource/orders-db',
    );
    await waitFor(() => expect(api.listFindings).toHaveBeenCalledTimes(2));
    expect(api.listFindings).toHaveBeenCalledWith(
      expect.objectContaining({ applicationRef: 'system:default/payments' }),
    );
    expect(await screen.findByText('No open findings.')).toBeVisible();
  });

  it('says when a scan failed, and not that nothing was found', async () => {
    render(
      database,
      {
        getEntityPosture: async () => ({
          ...entityPosture(),
          scans: [
            {
              source: 'cloud-scanner',
              scope: 'config',
              failedAt: SCANNED,
              error: 'It timed out',
            },
          ],
        }),
      },
      'security',
    );
    expect(await screen.findByText('It timed out')).toBeVisible();
    expect(screen.getByText(/^It never succeeded/)).toBeVisible();
    expect(await screen.findAllByText(/^Not known: no scan/)).toHaveLength(2);
    expect(screen.queryByText('No open findings.')).toBeNull();
  });
});
