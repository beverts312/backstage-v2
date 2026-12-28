import { TestDatabaseId, TestDatabases } from '@backstage/backend-test-utils';
import { PolicyResultInput, VulnerabilityInput } from '../reports/findings';
import { EntityStore } from './EntityStore';
import { applyDatabaseMigrations } from './migrations';
import { PolicyStore } from './PolicyStore';
import { ReportInput, ReportStore } from './ReportStore';

jest.setTimeout(60_000);

const API = 'component:default/api';
const WEB = 'component:default/web';
const CVE = 'CVE-2026-0001';
const GHSA = 'GHSA-aaaa-bbbb-cccc';

/** A time on the day of the tests. */
const at = (hour: number) => new Date(Date.UTC(2027, 0, 15, hour));

const fail = (policyId: string, subject?: string): PolicyResultInput => ({
  policyId,
  result: 'fail',
  subject,
});

const vulnerability = (
  id: string,
  overrides: Partial<VulnerabilityInput> = {},
): VulnerabilityInput => ({
  id,
  aliases: [],
  severity: 'high',
  links: [],
  package: 'openssl',
  ...overrides,
});

describe('ReportStore', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  async function setUp(databaseId: TestDatabaseId) {
    const knex = await databases.init(databaseId);
    await applyDatabaseMigrations(knex);
    const entities = new EntityStore(knex);
    await entities.saveEntity({ entityRef: API, ownerRefs: [] });
    await entities.saveEntity({ entityRef: WEB, ownerRefs: [] });
    const policies = new PolicyStore(knex);
    for (const id of ['P1', 'P2']) {
      await policies.createPolicy(id, {
        content: {
          name: id,
          category: 'Test',
          severity: 'high',
          description: 'Test',
          remediation: '',
          targets: [{ kind: 'Component' }],
          aliases: [],
        },
        authorRef: 'user:default/alice',
      });
    }

    const store = new ReportStore(knex);
    const record = (hour: number, report: Partial<ReportInput> = {}) =>
      store.record({
        entityRef: API,
        source: 'external:scanner',
        scope: 'config',
        status: 'succeeded',
        completedAt: at(hour),
        results: [],
        vulnerabilities: [],
        ...report,
      });
    /** The findings as `name state`, sorted. */
    const findings = async (where: object = {}) =>
      (await knex('security_findings').where(where))
        .map(
          row =>
            `${row.policy_id ?? row.vulnerability_id}${
              row.subject ? `:${row.subject}` : ''
            } ${row.state}`,
        )
        .sort();
    const results = async () =>
      (await knex('security_policy_results').orderBy('policy_id')).map(
        row => `${row.policy_id} ${row.result}`,
      );
    return { knex, entities, policies, store, record, findings, results };
  }

  const summary = (counts: object) => ({
    opened: 0,
    reopened: 0,
    resolved: 0,
    unchanged: 0,
    ...counts,
  });

  describe.each(databases.eachSupportedId())('%p', databaseId => {
    it('opens, keeps, resolves and reopens findings', async () => {
      const { knex, record, findings, results } = await setUp(databaseId);
      const both = {
        results: [fail('P1', 'a'), fail('P1', 'b')],
        vulnerabilities: [vulnerability(CVE)],
      };
      await expect(record(1, both)).resolves.toEqual({
        reportId: expect.any(String),
        outcome: 'recorded',
        findings: summary({ opened: 3 }),
      });
      await expect(
        record(2, {
          results: [fail('P1', 'a'), { policyId: 'P2', result: 'pass' }],
        }),
      ).resolves.toMatchObject({
        findings: summary({ resolved: 2, unchanged: 1 }),
      });
      await expect(findings()).resolves.toEqual([
        `${CVE} resolved`,
        'P1:a open',
        'P1:b resolved',
      ]);
      await expect(results()).resolves.toEqual(['P1 fail', 'P2 pass']);

      await expect(record(3, both)).resolves.toMatchObject({
        findings: summary({ reopened: 2, unchanged: 1 }),
      });
      await expect(results()).resolves.toEqual(['P1 fail']);
      const row = await knex('security_findings')
        .where({ subject: 'b' })
        .first();
      expect(new Date(row.first_seen_at)).toEqual(at(1));
      expect(new Date(row.last_seen_at)).toEqual(at(3));
      expect(new Date(row.reopened_at)).toEqual(at(3));
      expect(row.resolved_at).toBeNull();
    });

    it('resolves nothing for a failed report', async () => {
      const { knex, record, findings, results } = await setUp(databaseId);
      await record(1, { results: [fail('P1')] });
      await expect(
        record(3, { status: 'failed', error: 'No access' }),
      ).resolves.toMatchObject({ outcome: 'recorded', findings: summary({}) });
      await expect(findings()).resolves.toEqual(['P1 open']);
      await expect(results()).resolves.toEqual(['P1 fail']);
      const scan = await knex('security_scans').first();
      expect(new Date(scan.succeeded_at)).toEqual(at(1));
      expect(new Date(scan.failed_at)).toEqual(at(3));
      expect(scan.error).toBe('No access');

      // Late, but still the last that succeeded.
      await expect(record(2)).resolves.toMatchObject({
        outcome: 'recorded',
        findings: summary({ resolved: 1 }),
      });
      await expect(
        record(2, { status: 'failed', error: 'Late' }),
      ).resolves.toMatchObject({ outcome: 'outdated' });
    });

    it('ignores reports that are repeated or out of order', async () => {
      const { knex, record, findings } = await setUp(databaseId);
      const first = { results: [fail('P1')] };
      await record(2, first);
      await expect(record(2, first)).resolves.toEqual({
        outcome: 'repeated',
        findings: summary({}),
      });
      await expect(record(1)).resolves.toEqual({
        outcome: 'outdated',
        findings: summary({}),
      });
      await expect(findings()).resolves.toEqual(['P1 open']);
      await expect(knex('security_reports')).resolves.toHaveLength(1);
    });

    it('keeps sources, scopes and entities apart', async () => {
      const { record, findings } = await setUp(databaseId);
      const others = [
        { source: 'external:other' },
        { scope: 'deps' },
        { entityRef: WEB },
      ];
      const found = {
        results: [fail('P1')],
        vulnerabilities: [vulnerability(CVE)],
      };
      await record(5, found);
      for (const other of others) {
        // Older than the first, which is of no matter to it.
        await expect(record(1, { ...found, ...other })).resolves.toMatchObject({
          findings: summary({ opened: 2 }),
        });
      }
      await record(6);
      await expect(findings({ state: 'resolved' })).resolves.toHaveLength(2);
      await expect(findings({ state: 'open' })).resolves.toHaveLength(6);
    });

    it('records simultaneous reports one after the other', async () => {
      const { knex, record, findings } = await setUp(databaseId);
      const same = await Promise.all(
        Array.from({ length: 6 }, () =>
          record(1, {
            results: [fail('P1')],
            vulnerabilities: [vulnerability(CVE)],
          }),
        ),
      );
      expect(same.map(r => r.outcome).sort()).toEqual([
        'recorded',
        ...Array(5).fill('repeated'),
      ]);
      await expect(findings()).resolves.toEqual([`${CVE} open`, 'P1 open']);

      // Whatever the order they get in, the last one counts.
      await Promise.all(
        [2, 3, 4, 5, 6].map(hour =>
          record(hour, { results: [fail('P1', `at ${hour}`)] }),
        ),
      );
      await expect(findings({ state: 'open' })).resolves.toEqual([
        'P1:at 6 open',
      ]);
      const scan = await knex('security_scans').first();
      expect(new Date(scan.succeeded_at)).toEqual(at(6));
    });

    it('keeps the findings of a policy that could not be checked', async () => {
      const { record, findings, results } = await setUp(databaseId);
      await record(1, { results: [fail('P1', 'a'), fail('P2', 'a')] });
      await expect(
        record(2, {
          results: [
            { policyId: 'P1', result: 'error', message: 'Timed out' },
            { policyId: 'P2', result: 'pass' },
          ],
        }),
      ).resolves.toMatchObject({
        findings: summary({ resolved: 1, unchanged: 1 }),
      });
      await expect(findings()).resolves.toEqual(['P1:a open', 'P2:a resolved']);
      await expect(results()).resolves.toEqual(['P1 error', 'P2 pass']);
    });

    it('leaves the results of a retired policy as they are', async () => {
      const { policies, record, findings, results } = await setUp(databaseId);
      await record(1, { results: [fail('P1'), fail('P2')] });
      await policies.changeState('P1', {
        state: 'retired',
        baseRevision: 1,
        authorRef: 'user:default/alice',
      });
      await record(2);
      await expect(findings()).resolves.toEqual(['P1 open', 'P2 resolved']);
      await expect(results()).resolves.toEqual(['P1 fail']);
    });

    it('counts the same finding once, and follows changes to it', async () => {
      const { knex, record } = await setUp(databaseId);
      await record(1, {
        results: [
          { policyId: 'P1', result: 'pass' },
          { ...fail('P1', 'a'), message: 'Line 1' },
          { ...fail('P1', 'a'), message: 'Line 9' },
        ],
        vulnerabilities: [
          vulnerability(CVE, { severity: 'low', cvss: 3.1, installed: '2.0' }),
          vulnerability(CVE, {
            severity: 'critical',
            cvss: 9.8,
            installed: '1.0',
          }),
        ],
      });
      const rows = await knex('security_findings').orderBy('occurrences');
      expect(rows).toHaveLength(2);
      expect(rows.find(r => r.policy_id)).toMatchObject({
        message: 'Line 1',
        occurrences: 2,
      });
      expect(rows.find(r => r.vulnerability_id)).toMatchObject({
        severity: 'critical',
        cvss: 9.8,
        installed: '1.0, 2.0',
        occurrences: 2,
      });

      await expect(
        record(2, {
          vulnerabilities: [
            vulnerability(CVE, { installed: '2.1', fixed: '3.0' }),
          ],
        }),
      ).resolves.toMatchObject({
        findings: summary({ resolved: 1, unchanged: 1 }),
      });
      await expect(
        knex('security_findings').where({ vulnerability_id: CVE }).first(),
      ).resolves.toMatchObject({
        severity: 'high',
        cvss: null,
        installed: '2.1',
        fixed: '3.0',
        occurrences: 1,
      });
    });

    it('makes one vulnerability of a CVE and its GHSA ID', async () => {
      const { knex, record, findings } = await setUp(databaseId);
      const other = { source: 'external:other' };
      // Two sources that don't say that it is the same one.
      await record(1, {
        vulnerabilities: [vulnerability('ghsa-AAAA-bbbb-cccc')],
      });
      await record(1, { ...other, vulnerabilities: [vulnerability(CVE)] });
      await expect(findings()).resolves.toEqual([
        `${CVE} open`,
        `${GHSA} open`,
      ]);

      // A third one does.
      await record(1, {
        source: 'external:third',
        vulnerabilities: [
          vulnerability('SNYK-1', {
            aliases: [CVE, GHSA],
            summary: 'Bad',
            links: ['https://example.com/a'],
          }),
        ],
      });
      await expect(findings()).resolves.toEqual(Array(3).fill(`${CVE} open`));
      await expect(knex('security_vulnerabilities')).resolves.toEqual([
        { id: CVE, summary: 'Bad', links: '["https://example.com/a"]' },
      ]);

      // The first still only knows the GHSA ID, and it is the same finding.
      await expect(
        record(2, { vulnerabilities: [vulnerability(GHSA)] }),
      ).resolves.toMatchObject({ findings: summary({ unchanged: 1 }) });
    });

    it('makes one finding of two that turn out to be the same', async () => {
      const { knex, record, findings } = await setUp(databaseId);
      await record(1, { vulnerabilities: [vulnerability(GHSA)] });
      await record(2, { vulnerabilities: [vulnerability(CVE)] });
      await expect(findings()).resolves.toEqual([
        `${CVE} open`,
        `${GHSA} resolved`,
      ]);
      await expect(
        record(3, {
          vulnerabilities: [vulnerability(CVE, { aliases: [GHSA] })],
        }),
      ).resolves.toMatchObject({ findings: summary({ unchanged: 1 }) });
      await expect(findings()).resolves.toEqual([`${CVE} open`]);
      const row = await knex('security_findings').first();
      expect(new Date(row.first_seen_at)).toEqual(at(1));
    });

    it('never makes one of two CVE IDs', async () => {
      const { record, findings } = await setUp(databaseId);
      const second = 'CVE-2026-0002';
      await record(1, {
        vulnerabilities: [
          vulnerability(CVE, { aliases: [GHSA] }),
          vulnerability(second, { aliases: [GHSA] }),
          vulnerability('GHSA-dddd-dddd-dddd', { aliases: [CVE, second] }),
        ],
      });
      await expect(findings()).resolves.toEqual([
        `${CVE} open`,
        `${second} open`,
        'GHSA-dddd-dddd-dddd open',
      ]);
    });

    it('copes with simultaneous reports that link the same vulnerabilities', async () => {
      const { knex, record, findings } = await setUp(databaseId);
      const ids = Array.from({ length: 20 }, (_, i) => ({
        cve: `CVE-2026-${1000 + i}`,
        ghsa: `GHSA-aaaa-aaaa-${1000 + i}`,
      }));
      await Promise.all(
        Array.from({ length: 9 }, (_, i) =>
          record(1, {
            source: `external:${i}`,
            vulnerabilities: ids.map(
              ({ cve, ghsa }) =>
                [
                  vulnerability(cve),
                  vulnerability(ghsa),
                  vulnerability(ghsa, { aliases: [cve] }),
                ].at(i % 3)!,
            ),
          }),
        ),
      );
      await expect(knex('security_vulnerabilities')).resolves.toHaveLength(20);
      const all = await findings({ state: 'open' });
      expect(all).toHaveLength(9 * 20);
      expect(all.every(name => name.startsWith('CVE-'))).toBe(true);
    });

    it('takes thousands of results', async () => {
      const { record } = await setUp(databaseId);
      const report = {
        results: Array.from({ length: 3000 }, (_, i) => fail('P1', `${i}`)),
        vulnerabilities: Array.from({ length: 3000 }, (_, i) =>
          vulnerability(`CVE-2026-${10000 + i}`),
        ),
      };
      await expect(record(1, report)).resolves.toMatchObject({
        findings: summary({ opened: 6000 }),
      });
      await expect(record(2, report)).resolves.toMatchObject({
        findings: summary({ unchanged: 6000 }),
      });
      await expect(record(3)).resolves.toMatchObject({
        findings: summary({ resolved: 6000 }),
      });
    });

    it('deletes old reports and findings that were resolved long ago', async () => {
      const { knex, store, record, findings } = await setUp(databaseId);
      await record(1, { results: [fail('P1', 'a'), fail('P1', 'b')] });
      await record(2, { results: [fail('P1', 'b')] });
      const never = new Date(0);
      await expect(
        store.deleteOld({ reportsBefore: never, resolvedBefore: at(2) }),
      ).resolves.toEqual({ reports: 0, findings: 0 });
      await expect(
        store.deleteOld({
          reportsBefore: new Date(Date.now() + 60_000),
          resolvedBefore: at(3),
        }),
      ).resolves.toEqual({ reports: 2, findings: 1 });
      await expect(findings()).resolves.toEqual(['P1:b open']);
      await expect(knex('security_policy_results')).resolves.toHaveLength(1);
      await expect(record(2)).resolves.toMatchObject({ outcome: 'repeated' });
    });

    it('deletes the results of an entity with it', async () => {
      const { knex, entities, record } = await setUp(databaseId);
      await record(1, {
        results: [fail('P1')],
        vulnerabilities: [vulnerability(CVE)],
      });
      await entities.applySnapshot({
        startedAt: new Date(Date.now() + 60_000),
        entities: [{ entityRef: WEB, ownerRefs: [] }],
        members: [],
      });
      await entities.deleteRemovedBefore(new Date(Date.now() + 60_000));
      for (const table of ['findings', 'policy_results', 'reports', 'scans']) {
        await expect(knex(`security_${table}`)).resolves.toEqual([]);
      }
    });
  });
});
