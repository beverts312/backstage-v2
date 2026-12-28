import { reportSchema } from './reports';

const report = {
  target: { githubRepo: 'acme/api' },
  scope: 'deps',
  status: 'succeeded',
  completedAt: '2027-01-15T10:00:00Z',
};
const vulnerability = { id: 'CVE-2026-0001', severity: 'high', package: 'a' };

const issuesOf = (change: object) =>
  (reportSchema.safeParse({ ...report, ...change }).error?.issues ?? []).map(
    issue => `${issue.path.join('.')}: ${issue.message}`,
  );

describe('reportSchema', () => {
  it('fills in what was left out', () => {
    expect(
      reportSchema.parse({ ...report, vulnerabilities: [vulnerability] }),
    ).toEqual({
      ...report,
      completedAt: new Date('2027-01-15T10:00:00Z'),
      policies: [],
      vulnerabilities: [{ ...vulnerability, aliases: [], links: [] }],
    });
  });

  it('takes a time in any zone, and a failed report', () => {
    expect(
      reportSchema
        .parse({
          ...report,
          completedAt: '2027-01-15T12:00:00.5+02:00',
          status: 'failed',
          error: 'No access',
        })
        .completedAt.toISOString(),
    ).toBe('2027-01-15T10:00:00.500Z');
  });

  it.each<[object, string]>([
    [
      { target: {} },
      'target: Must have one of entityRef, externalId and githubRepo',
    ],
    [
      { target: { entityRef: 'component:a', githubRepo: 'a/b' } },
      'target: Must have one of entityRef, externalId and githubRepo',
    ],
    [{ status: 'failed' }, 'error: A failed report must say why'],
    [{ error: 'Oh no' }, 'error: Only a failed report has an error'],
    [
      {
        status: 'failed',
        error: 'Oh no',
        policies: [{ id: 'A', result: 'pass' }],
      },
      'policies: A failed report has no results',
    ],
    [
      { vulnerabilities: [{ ...vulnerability, aliases: ['CWE-79'] }] },
      'vulnerabilities.0.aliases.0: Must be a CVE or GHSA ID',
    ],
  ])('refuses %j', (change, issue) => {
    expect(issuesOf(change)).toEqual([issue]);
  });

  it('refuses links that are not web pages, and times without a zone', () => {
    const links = ['data:text/html,hello'];
    expect(
      issuesOf({ vulnerabilities: [{ ...vulnerability, links }] }),
    ).toHaveLength(1);
    expect(issuesOf({ completedAt: '2027-01-15T10:00:00' })).toHaveLength(1);
  });
});
