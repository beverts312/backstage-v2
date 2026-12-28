import {
  Finding,
  VulnerabilityDetails,
  VulnerabilitySummary,
} from '@beverts312/backstage-plugin-security-common';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { failure } from './__testUtils__';
import { renderPage } from './__testUtils__/renderPage';

const CVE = 'CVE-1900-0001';
const PATH = '/security/vulnerabilities';
const API = 'component:default/api';
const WORKER = 'component:default/worker';

const vulnerability = (
  more: Partial<VulnerabilitySummary> = {},
): VulnerabilitySummary => ({
  id: CVE,
  aliases: ['GHSA-aaaa-bbbb-cccc'],
  summary: 'It is bad',
  severity: 'critical',
  cvss: 9.8,
  fix: 'some',
  entityCount: 2,
  exemptEntityCount: 1,
  isExempt: false,
  firstSeenAt: '2027-01-10T10:00:00Z',
  ...more,
});

const details = (
  more: Partial<VulnerabilityDetails> = {},
): VulnerabilityDetails => ({
  ...vulnerability(),
  links: ['https://example.com/1'],
  severities: [
    { source: 'deps', severity: 'critical', cvss: 9.8 },
    { source: 'repo', severity: 'high' },
  ],
  applications: [
    {
      entityRef: 'system:default/shop',
      affectedRefs: [API, WORKER],
      isExempt: false,
    },
    {
      entityRef: WORKER,
      affectedRefs: [WORKER, 'resource:default/image'],
      isExempt: true,
    },
  ],
  ...more,
});

const finding: Finding = {
  id: 'f1',
  type: 'vulnerability',
  entityRef: API,
  source: 'deps',
  scope: 'all',
  severity: 'critical',
  vulnerability: {
    id: CVE,
    package: 'openssl',
    installed: '3.0.1',
    fixed: '3.0.2',
  },
  subject: 'yarn.lock',
  occurrences: 1,
  state: 'open',
  firstSeenAt: '2027-01-10T10:00:00Z',
  lastSeenAt: '2027-01-11T10:00:00Z',
};

const rejectWith = (status: number) => async () => {
  throw await failure(status);
};

describe('CVEs page', () => {
  it('has a row for each CVE', async () => {
    renderPage(
      {
        listVulnerabilities: async () => ({
          items: [
            vulnerability(),
            vulnerability({
              id: 'CVE-1900-0002',
              aliases: [],
              severity: 'unknown',
              fix: 'none',
              entityCount: 1,
              isExempt: true,
            }),
          ],
          totalCount: 2,
        }),
      },
      { path: PATH },
    );
    const table = within(await screen.findByRole('grid', { name: 'CVEs' }));
    const [, first, second] = table.getAllByRole('row');
    expect(within(first).getByRole('link', { name: CVE })).toHaveAttribute(
      'href',
      `${PATH}/${CVE}`,
    );
    expect(first).toHaveTextContent('GHSA-aaaa-bbbb-cccc · It is bad');
    expect(first).toHaveTextContent('Critical');
    expect(first).toHaveTextContent('2 entities1 exempt');
    expect(first).toHaveTextContent('For some packages');
    expect(second).toHaveTextContent('1 entityExempt');
    expect(second).toHaveTextContent('No known fix');
    expect(screen.getByText('2 CVEs')).toBeVisible();
  });

  it('takes the filters from the URL', async () => {
    const query = new URLSearchParams({
      q: 'openssl',
      severity: 'high',
      owner: 'group:default/sre',
      exempt: 'no',
      offset: '50',
    });
    const api = renderPage({}, { path: `${PATH}?${query}` });
    expect(await screen.findByText(/No CVEs match/)).toBeVisible();
    expect(api.listVulnerabilities).toHaveBeenLastCalledWith({
      q: 'openssl',
      severity: ['high'],
      ownerRef: ['group:default/sre'],
      exempt: false,
      limit: 50,
      offset: 50,
    });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText(/No open CVEs are known/)).toBeVisible();
    expect(api.listVulnerabilities).toHaveBeenLastCalledWith({
      limit: 50,
      offset: 0,
    });

    await user.type(screen.getByRole('textbox'), 'CVE-1');
    await waitFor(() =>
      expect(api.listVulnerabilities).toHaveBeenLastCalledWith({
        q: 'CVE-1',
        limit: 50,
        offset: 0,
      }),
    );
  });

  it('tells users without access from errors', async () => {
    renderPage({ listVulnerabilities: rejectWith(403) }, { path: PATH });
    expect(await screen.findByText('You may not see findings.')).toBeVisible();
  });
});

describe('CVE page', () => {
  const path = `${PATH}/${CVE}`;

  it('says where we are affected, and through what', async () => {
    const api = renderPage(
      {
        getVulnerability: async () => details(),
        listFindings: async () => ({ items: [finding], totalCount: 1 }),
      },
      { path },
    );
    const about = within(await screen.findByRole('region', { name: 'About' }));
    expect(about.getByText('GHSA-aaaa-bbbb-cccc')).toBeVisible();
    expect(
      about.getByText(/the highest of what the sources say/),
    ).toHaveTextContent('Critical (CVSS 9.8), the highest');
    const [deps, repo] = about.getAllByRole('listitem');
    expect(deps).toHaveTextContent('deps: Critical (CVSS 9.8)');
    expect(repo).toHaveTextContent('repo: High');
    expect(about.getByText('2 entities, 1 exempt')).toBeVisible();
    expect(about.getByRole('link', { name: /example.com\/1/ })).toHaveAttribute(
      'href',
      'https://example.com/1',
    );

    const applications = within(
      screen.getByRole('grid', { name: 'Affected applications' }),
    );
    const [, shop, worker] = applications.getAllByRole('row');
    expect(shop).toHaveTextContent('shopapi, workerNone');
    expect(worker).toHaveTextContent('workerItself, imageExempt');

    const packages = within(
      await screen.findByRole('grid', { name: 'Packages' }),
    );
    const [, row] = packages.getAllByRole('row');
    expect(row).toHaveTextContent('openssl 3.0.1');
    expect(row).toHaveTextContent('yarn.lock');
    expect(row).toHaveTextContent('3.0.2');
    expect(api.getVulnerability).toHaveBeenCalledWith(CVE);
    expect(api.listFindings).toHaveBeenCalledWith({
      vulnerabilityId: CVE,
      limit: 20,
      offset: 0,
    });
  });

  it('is short if there is little to say', async () => {
    const parts = Array.from({ length: 7 }, (_, i) => `resource:default/r${i}`);
    renderPage(
      {
        getVulnerability: async () =>
          details({
            severities: [{ source: 'deps', severity: 'critical' }],
            links: [],
            applications: [
              { entityRef: API, affectedRefs: parts, isExempt: false },
            ],
          }),
      },
      { path },
    );
    expect(await screen.findByText(/and 2 more/)).toBeVisible();
    expect(screen.queryByText(/the highest of/)).toBeNull();
    expect(screen.queryByText('Links')).toBeNull();
  });

  it('pages through many applications', async () => {
    renderPage(
      {
        getVulnerability: async () =>
          details({
            applications: Array.from({ length: 21 }, (_, i) => ({
              entityRef: `component:default/c${i}`,
              affectedRefs: [`component:default/c${i}`],
              isExempt: false,
            })),
          }),
      },
      { path },
    );
    expect(await screen.findByRole('link', { name: 'c19' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'c20' })).toBeNull();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: /next/i }));
    expect(await screen.findByRole('link', { name: 'c20' })).toBeVisible();
  });

  it.each([
    [404, /CVE-1900-0001 isn't open on any entity/],
    [403, /You may not see findings/],
    [500, /It broke/],
  ])('tells what a %s is', async (status, text) => {
    renderPage({ getVulnerability: rejectWith(status) }, { path });
    expect(await screen.findByText(text)).toBeVisible();
    expect(screen.getByRole('link', { name: 'All CVEs' })).toHaveAttribute(
      'href',
      PATH,
    );
  });
});
