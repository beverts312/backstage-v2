import { Finding } from '@beverts312/backstage-plugin-security-common';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { failure, overview, summary } from './__testUtils__';
import { policy, renderPage } from './__testUtils__/renderPage';

const DAY = 24 * 60 * 60 * 1000;
const SHOP = 'system:default/shop';

const finding = (id: string, more: Partial<Finding> = {}): Finding => ({
  id,
  type: 'policy',
  entityRef: 'resource:default/orders-db',
  source: 'cloud-scanner',
  scope: 'config',
  severity: 'high',
  policy: { id: 'P_1', name: 'Backed up', category: 'Data', severity: 'high' },
  message: 'Backups are off',
  occurrences: 1,
  state: 'open',
  firstSeenAt: '2027-01-10T10:00:00Z',
  lastSeenAt: '2027-01-11T10:00:00Z',
  ...more,
});

const cve = finding('f2', {
  type: 'vulnerability',
  policy: undefined,
  message: undefined,
  vulnerability: {
    id: 'CVE-1900-0001',
    summary: 'It is bad',
    package: 'openssl',
    installed: '3.0.1',
  } as Finding['vulnerability'],
  exemptUntil: '2027-03-01T10:00:00Z',
});

const failing = (entityRef: string) =>
  summary({
    entityRef,
    policies: { fail: 1 },
    failing: { critical: 1 },
    lastScannedAt: '2027-01-10T10:00:00Z',
  });

const noDb = async () => {
  throw await failure(403);
};

describe('overview', () => {
  const counts = overview({
    entities: [
      {
        kind: 'System',
        compliant: 0,
        nonCompliant: 7,
        incomplete: 2,
        notApplicable: 0,
      },
      {
        kind: 'API',
        compliant: 0,
        nonCompliant: 0,
        incomplete: 0,
        notApplicable: 0,
      },
    ],
    openFindings: { critical: 3, high: 0, medium: 0, low: 0, unknown: 1 },
    exemptFindings: 4,
    vulnerabilities: { critical: 2, high: 0, medium: 0, low: 0, unknown: 0 },
    exemptVulnerabilities: 1,
  });

  it('links each number to the list behind it', async () => {
    const api = renderPage({
      getOverview: async () => counts,
      listEntities: async query =>
        query?.kind?.includes('System')
          ? { items: [failing(SHOP)], totalCount: 7 }
          : { items: [], totalCount: 0 },
      listFindings: async () => ({ items: [finding('f1')], totalCount: 1 }),
    });
    const hrefs: Record<string, string> = {
      'Systems, Not compliant: 7':
        '/security/entities?kind=System&compliance=non-compliant',
      'Systems, Not fully checked: 2':
        '/security/entities?kind=System&compliance=incomplete',
      'Critical findings: 3': '/security/findings?severity=critical&exempt=no',
      'Unknown findings: 1': '/security/findings?severity=unknown&exempt=no',
      'Exempt findings: 4': '/security/findings?exempt=yes',
      'Critical CVEs: 2':
        '/security/vulnerabilities?severity=critical&exempt=no',
      'Exempt CVEs: 1': '/security/vulnerabilities?exempt=yes',
      "Systems and components that aren't compliant: see all 7":
        '/security/entities?kind=application&compliance=non-compliant',
      shop: '/catalog/default/system/shop',
      'Backed up': '/security/policies/P_1',
    };
    for (const [name, href] of Object.entries(hrefs)) {
      expect(await screen.findByRole('link', { name })).toHaveAttribute(
        'href',
        href,
      );
    }
    // Zeros have no list, and kinds without entities no row.
    expect(screen.queryByRole('link', { name: /High findings/ })).toBeNull();
    expect(screen.queryByText('APIs')).toBeNull();
    // All of these are on the page already.
    expect(
      screen.queryByRole('link', { name: /Oldest open findings/ }),
    ).toBeNull();
    expect(screen.getByText('None is known to fail a policy.')).toBeVisible();
    expect(screen.queryByText(/Only counts the entities/)).toBeNull();
    expect(api.listFindings).toHaveBeenCalledWith({
      exempt: false,
      sort: 'oldest',
      limit: 5,
    });
  });

  it('tells owners that it is about their entities', async () => {
    renderPage({ getOverview: async () => ({ ...counts, isLimited: true }) });
    expect(await screen.findByText(/Only counts the entities/)).toBeVisible();
  });

  it.each([
    [true, /You see those of the entities that you own/],
    [false, /Nothing is known about any entity yet/],
  ])('says why it is empty, if limited is %s', async (isLimited, text) => {
    renderPage({ getOverview: async () => overview({ isLimited }) });
    expect(await screen.findByText(text)).toBeVisible();
  });

  it('tells users without access from errors', async () => {
    renderPage({ getOverview: noDb });
    expect(await screen.findByText('You may not see findings.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Policies' })).toBeVisible();
  });

  it('shows errors', async () => {
    renderPage({
      getOverview: async () => {
        throw await failure(500);
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('It broke');
  });
});

describe('findings page', () => {
  const PATH = '/security/findings';

  it('lists failures and CVEs', async () => {
    renderPage(
      {
        listFindings: async () => ({
          items: [finding('f1', { subject: 'eu-west-1' }), cve],
          totalCount: 2,
        }),
      },
      { path: PATH },
    );
    const table = within(await screen.findByRole('grid', { name: 'Findings' }));
    const [, first, second] = table.getAllByRole('row');
    expect(first).toHaveTextContent('Backed up');
    expect(first).toHaveTextContent('eu-west-1 · Backups are off');
    expect(first).toHaveTextContent('by cloud-scanner');
    expect(
      within(second).getByRole('link', { name: 'CVE-1900-0001' }),
    ).toHaveAttribute('href', '/security/vulnerabilities/CVE-1900-0001');
    expect(second).toHaveTextContent('openssl 3.0.1 · It is bad');
    expect(second).toHaveTextContent('Exempt until');
    expect(screen.getByText('2 findings')).toBeVisible();
  });

  it('takes every filter from the URL', async () => {
    const query = new URLSearchParams({
      type: 'policy',
      severity: 'high',
      policy: 'P_1',
      owner: 'group:default/sre',
      kind: 'Resource',
      entityType: 'database',
      age: '30',
      exempt: 'no',
      sort: 'oldest',
      offset: '50',
    });
    const api = renderPage(
      { getPolicy: async id => policy(id) },
      { path: `${PATH}?${query}` },
    );
    expect(await screen.findByText(/No findings match/)).toBeVisible();
    expect(api.listFindings).toHaveBeenLastCalledWith({
      type: 'policy',
      severity: ['high'],
      policyId: 'P_1',
      ownerRef: ['group:default/sre'],
      entityKind: 'Resource',
      entityType: ['database'],
      firstSeenBefore: expect.any(String),
      exempt: false,
      sort: 'oldest',
      limit: 50,
      offset: 50,
    });
    const before = api.listFindings.mock.lastCall![0]!.firstSeenBefore!;
    const days = (Date.now() - new Date(before).getTime()) / DAY;
    expect(Math.round(days)).toBe(30);
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: /Policy/ })).toHaveValue(
        'Name of P_1',
      ),
    );
    expect(screen.getByRole('combobox', { name: /Owner/ })).toHaveValue(
      'group:default/sre',
    );

    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(
      await screen.findByText('There are no open findings.'),
    ).toBeVisible();
    expect(api.listFindings).toHaveBeenLastCalledWith({ limit: 50, offset: 0 });
  });

  it('leaves out what it does not know from the URL', async () => {
    const api = renderPage(
      {},
      { path: `${PATH}?severity=bad&kind=Group&age=x&exempt=maybe&sort=up` },
    );
    expect(
      await screen.findByText('There are no open findings.'),
    ).toBeVisible();
    expect(api.listFindings).toHaveBeenLastCalledWith({ limit: 50, offset: 0 });
  });

  it('searches for policies in the backend', async () => {
    const user = userEvent.setup();
    const api = renderPage(
      {
        getPolicy: async id => policy(id),
        listPolicies: async query => ({
          items: query?.q ? [policy('P_9')] : [policy('P_1')],
          totalCount: 1,
        }),
      },
      { path: PATH },
    );
    const input = await screen.findByRole('combobox', { name: /Policy/ });
    await user.type(input, 'nine');
    await user.click(
      await screen.findByRole('option', { name: /Name of P_9/ }),
    );
    expect(api.listPolicies).toHaveBeenLastCalledWith(
      expect.objectContaining({ state: ['enabled'], limit: 50 }),
    );
    await waitFor(() =>
      expect(api.listFindings).toHaveBeenLastCalledWith({
        policyId: 'P_9',
        limit: 50,
        offset: 0,
      }),
    );

    // Emptying it takes the filter away, without losing the focus.
    await user.clear(input);
    await waitFor(() =>
      expect(api.listFindings).toHaveBeenLastCalledWith({
        limit: 50,
        offset: 0,
      }),
    );
    expect(input).toHaveFocus();

    // CVEs have no policy.
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'All Finding' }));
    await user.click(await screen.findByRole('option', { name: 'CVEs' }));
    await waitFor(() =>
      expect(api.listFindings).toHaveBeenLastCalledWith({
        type: 'vulnerability',
        limit: 50,
        offset: 0,
      }),
    );
    expect(screen.queryByRole('combobox', { name: /Policy/ })).toBeNull();
  });

  it('tells users without access from errors', async () => {
    renderPage({ listFindings: noDb }, { path: PATH });
    expect(await screen.findByText('You may not see findings.')).toBeVisible();
  });
});

describe('entities page', () => {
  const PATH = '/security/entities';

  it('lists entities, with the filters of the URL', async () => {
    const api = renderPage(
      {
        listEntities: async () => ({ items: [failing(SHOP)], totalCount: 1 }),
      },
      { path: `${PATH}?kind=application&compliance=non-compliant&type=web` },
    );
    const table = within(await screen.findByRole('grid', { name: 'Entities' }));
    const [, row] = table.getAllByRole('row');
    expect(row).toHaveTextContent('shop');
    expect(row).toHaveTextContent('Not compliant');
    expect(row).toHaveTextContent('1 critical');
    expect(screen.getByText('1 entity')).toBeVisible();
    expect(api.listEntities).toHaveBeenLastCalledWith({
      kind: ['System', 'Component'],
      compliance: ['non-compliant'],
      type: ['web'],
      limit: 50,
      offset: 0,
    });

    const user = userEvent.setup();
    await user.click(
      screen.getByRole('button', { name: 'System or component Kind' }),
    );
    await user.click(await screen.findByRole('option', { name: 'Resource' }));
    await waitFor(() =>
      expect(api.listEntities).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: ['Resource'] }),
      ),
    );
  });

  it('says if there are none', async () => {
    renderPage({}, { path: PATH });
    expect(
      await screen.findByText(/There are no entities whose findings/),
    ).toBeVisible();
  });
});
