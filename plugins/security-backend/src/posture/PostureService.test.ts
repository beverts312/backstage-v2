import { TestDatabaseId, TestDatabases } from '@backstage/backend-test-utils';
import {
  PolicySeverity,
  PolicyState,
  PolicyTarget,
} from '@beverts312/backstage-plugin-security-common';
import { EntityStore } from '../database/EntityStore';
import { FrameworkStore } from '../database/FrameworkStore';
import { applyDatabaseMigrations } from '../database/migrations';
import { PolicyStore } from '../database/PolicyStore';
import { ListFindingsOptions, PostureStore } from '../database/PostureStore';
import { ReportInput, ReportStore } from '../database/ReportStore';
import { SecurityEntityAccess } from '../permissions';
import { ListEntitiesOptions, PostureService } from './PostureService';

jest.setTimeout(60_000);

const DAY = 24 * 60 * 60 * 1000;
const SHOP = 'system:default/shop';
const API = 'component:default/api';
const WORKER = 'component:default/worker';
const DB = 'resource:default/db';
const BUCKET = 'resource:default/bucket';
const DEV = 'group:default/dev';
const OPS = 'group:default/ops';

/** Developers own the application, and not the database it uses. */
const asDev: SecurityEntityAccess = { rule: 'entityOwner', claims: [DEV] };
const asNobody: SecurityEntityAccess = { rule: 'entityOwner', claims: [] };

const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

describe('PostureService', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  async function setUp(databaseId: TestDatabaseId) {
    const knex = await databases.init(databaseId);
    await applyDatabaseMigrations(knex);
    const entities = new EntityStore(knex);
    const catalog = [
      { entityRef: SHOP, ownerRefs: [DEV] },
      { entityRef: API, ownerRefs: [DEV], type: 'service' },
      { entityRef: WORKER, ownerRefs: [DEV], type: 'worker' },
      { entityRef: DB, ownerRefs: [OPS], type: 'database', vendor: 'aws' },
      { entityRef: BUCKET, ownerRefs: [OPS], type: 'bucket', vendor: 'aws' },
    ];
    const members = [
      [SHOP, API],
      [SHOP, WORKER],
      [SHOP, DB],
      [API, DB],
      [WORKER, DB],
    ].map(([applicationRef, entityRef]) => ({ applicationRef, entityRef }));
    const sync = (refs = catalog.map(entity => entity.entityRef)) =>
      entities.applySnapshot({
        startedAt: new Date(Date.now() + DAY),
        entities: catalog.filter(entity => refs.includes(entity.entityRef)),
        members: members.filter(member => refs.includes(member.entityRef)),
      });
    await sync();

    const policies = new PolicyStore(knex);
    const addPolicy = async (
      id: string,
      targets: PolicyTarget[],
      severity: PolicySeverity = 'high',
      state: PolicyState = 'enabled',
    ) => {
      const authorRef = 'user:default/admin';
      await policies.createPolicy(id, {
        authorRef,
        content: {
          name: id,
          category: 'Test',
          severity,
          description: 'Test',
          remediation: '',
          targets,
          aliases: [],
        },
      });
      if (state !== 'draft') {
        await policies.changeState(id, { state, baseRevision: 1, authorRef });
      }
    };
    await addPolicy('CODE', [{ kind: 'Component' }]);
    await addPolicy(
      'BACKUPS',
      [{ kind: 'Resource', type: 'database' }],
      'critical',
    );
    await addPolicy('DRAFT', [{ kind: 'Resource' }], 'low', 'draft');

    const reports = new ReportStore(knex);
    const report = (
      entityRef: string,
      results: Record<string, 'pass' | 'fail' | 'error'>,
      overrides: Partial<ReportInput> = {},
    ) =>
      reports.record({
        entityRef,
        source: 'scanner',
        scope: 'config',
        status: 'succeeded',
        completedAt: daysAgo(1),
        results: Object.entries(results).map(([policyId, result]) => ({
          policyId,
          result,
        })),
        vulnerabilities: [],
        ...overrides,
      });
    const cve = (
      id: string,
      severity: 'critical' | 'high' | 'low',
      aliases: string[] = [],
    ) => ({ id, severity, aliases, links: [], package: 'openssl' });

    const service = new PostureService({
      store: new PostureStore(knex),
      staleAfterMs: 30 * DAY,
    });
    const list = async (
      options: Partial<ListFindingsOptions> = {},
      entity: object = {},
      access: SecurityEntityAccess = 'all',
    ) => {
      const { items, totalCount } = await service.listFindings({
        entities: { access, ...entity },
        state: 'open',
        sort: 'severity',
        limit: 100,
        offset: 0,
        ...options,
      });
      return {
        items,
        totalCount,
        names: items.map(
          item =>
            `${item.policy?.id ?? item.vulnerability?.id} ${
              item.entityRef.split('/')[1]
            }`,
        ),
      };
    };
    const frameworks = new FrameworkStore(knex);
    return {
      addPolicy,
      cve,
      frameworks,
      list,
      policies,
      report,
      service,
      sync,
    };
  }

  describe.each(databases.eachSupportedId())('on %s', databaseId => {
    it('has the status of each control, of what the caller may see', async () => {
      const { addPolicy, frameworks, policies, report, service } = await setUp(
        databaseId,
      );
      await addPolicy('ENCRYPTED', [{ kind: 'Resource', type: 'database' }]);
      await addPolicy('NO_SUCH', [{ kind: 'API' }]);
      const controls = Object.entries({
        '1': ['CODE'],
        '2': ['BACKUPS'],
        '3': ['DRAFT'],
        '4': [],
        '5': ['ENCRYPTED'],
        '6': ['NO_SUCH'],
        // One of the policies isn't used, or has nothing to apply to.
        '7': ['CODE', 'DRAFT', 'NO_SUCH'],
        '10': ['CODE', 'BACKUPS'],
      }).map(([id, names]) => ({
        id,
        name: id,
        description: '',
        policies: names,
      }));
      const authorRef = 'user:default/admin';
      await frameworks.createFramework('FW', {
        authorRef,
        content: { name: 'FW', description: '', controls },
      });
      const statuses = async (access: SecurityEntityAccess = 'all') => {
        const [mapping] = await frameworks.listMappings('FW');
        const posture = await service.getFramework(mapping, access);
        return posture.controls.map(c => `${c.controlId} ${c.status}`);
      };
      expect(await statuses()).toEqual([
        '1 not-evaluated',
        '2 not-evaluated',
        '3 not-covered',
        '4 not-covered',
        '5 not-evaluated',
        '6 not-applicable',
        '7 not-evaluated',
        '10 not-evaluated',
      ]);

      await report(API, { CODE: 'pass' });
      expect((await statuses())[0]).toBe('1 incomplete');
      await report(WORKER, { CODE: 'pass' });
      await report(DB, { BACKUPS: 'fail' });
      expect(await statuses()).toEqual([
        '1 passing',
        '2 failing',
        '3 not-covered',
        '4 not-covered',
        '5 not-evaluated',
        '6 not-applicable',
        '7 passing',
        '10 failing',
      ]);

      // Developers may not see the database, nor that it fails.
      expect(await statuses(asDev)).toEqual([
        '1 passing',
        '2 not-applicable',
        '3 not-covered',
        '4 not-covered',
        '5 not-applicable',
        '6 not-applicable',
        '7 passing',
        '10 passing',
      ]);
      const mappings = await frameworks.listMappings();
      expect(await service.listFrameworks(mappings, 'all')).toEqual({
        isLimited: false,
        items: [
          {
            frameworkId: 'FW',
            controls: {
              passing: 2,
              failing: 2,
              incomplete: 0,
              notEvaluated: 1,
              notCovered: 2,
              notApplicable: 1,
            },
          },
        ],
      });
      const dev = await service.listFrameworks(mappings, asDev);
      expect(dev).toMatchObject({
        isLimited: true,
        items: [{ controls: { failing: 0, notApplicable: 3 } }],
      });
      const posture = await service.getFramework(mappings[0], 'all');
      expect(posture.policies.map(({ policyId }) => policyId)).toEqual([
        'BACKUPS',
        'CODE',
        'ENCRYPTED',
        'NO_SUCH',
      ]);
      expect(posture.policies[1].entities.pass).toBe(2);

      await policies.changeState('BACKUPS', {
        state: 'disabled',
        baseRevision: 2,
        authorRef,
      });
      expect((await statuses())[1]).toBe('2 not-covered');
      expect(await frameworks.listFrameworks()).toMatchObject([
        { controlCount: 8, coveredCount: 5 },
      ]);
    });

    it('has every applicable policy of an entity, and no other', async () => {
      const { cve, report, service } = await setUp(databaseId);
      await report(DB, { BACKUPS: 'fail', DRAFT: 'fail', CODE: 'fail' });
      await report(
        DB,
        { BACKUPS: 'pass' },
        { source: 'other', completedAt: daysAgo(2) },
      );
      await report(
        DB,
        {},
        {
          scope: 'deps',
          vulnerabilities: [cve('CVE-2026-0001', 'low')],
        },
      );
      await report(
        DB,
        {},
        {
          source: 'other',
          scope: 'deps',
          vulnerabilities: [cve('CVE-2026-0001', 'high')],
        },
      );
      await report(
        DB,
        {},
        {
          scope: 'network',
          status: 'failed',
          error: 'Timeout',
        },
      );

      const posture = await service.getEntity(DB, 'all');
      expect(posture?.summary).toEqual({
        entityRef: DB,
        compliance: 'non-compliant',
        exemptVulnerabilities: 0,
        policies: {
          pass: 0,
          fail: 1,
          exempt: 0,
          error: 0,
          stale: 0,
          notEvaluated: 0,
        },
        failing: { critical: 1, high: 0, medium: 0, low: 0 },
        // Once, with the worst severity.
        vulnerabilities: {
          critical: 0,
          high: 1,
          medium: 0,
          low: 0,
          unknown: 0,
        },
        lastScannedAt: expect.any(String),
      });
      expect(posture?.policies).toEqual([
        {
          policy: {
            id: 'BACKUPS',
            name: 'BACKUPS',
            category: 'Test',
            severity: 'critical',
          },
          status: 'fail',
          checks: [
            expect.objectContaining({
              source: 'other',
              result: 'pass',
              openFindings: 0,
            }),
            expect.objectContaining({
              source: 'scanner',
              result: 'fail',
              openFindings: 1,
            }),
          ],
        },
      ]);
      expect(posture?.scans.filter(scan => scan.failedAt)).toEqual([
        {
          source: 'scanner',
          scope: 'network',
          failedAt: expect.any(String),
          error: 'Timeout',
        },
      ]);

      const statusOf = async (ref: string) =>
        (await service.getEntity(ref, 'all'))?.summary.compliance;
      await expect(statusOf(API)).resolves.toBe('incomplete');
      await expect(statusOf(BUCKET)).resolves.toBe('not-applicable');
      await expect(statusOf('resource:default/x')).resolves.toBeUndefined();
    });

    it('fails a policy that failed and could not be checked since', async () => {
      const { list, report, service } = await setUp(databaseId);
      await report(DB, { BACKUPS: 'fail' }, { completedAt: daysAgo(2) });
      await report(DB, { BACKUPS: 'error' });
      const posture = await service.getEntity(DB, 'all');
      expect(posture?.policies[0]).toMatchObject({
        status: 'fail',
        checks: [{ result: 'error', openFindings: 1 }],
      });
      expect((await list()).totalCount).toBe(1);
    });

    it('is stale after a while', async () => {
      const { report, service } = await setUp(databaseId);
      await report(DB, { BACKUPS: 'pass' }, { completedAt: daysAgo(31) });
      const posture = await service.getEntity(DB, 'all');
      expect(posture?.policies[0].status).toBe('stale');
      expect(posture?.summary.compliance).toBe('incomplete');
    });

    it('counts what an application shares once', async () => {
      const { cve, report, service } = await setUp(databaseId);
      const vulnerabilities = [cve('CVE-2026-0001', 'high')];
      await report(API, { CODE: 'pass' }, { vulnerabilities });
      await report(WORKER, { CODE: 'pass' }, { vulnerabilities });
      await report(DB, { BACKUPS: 'fail' });

      const shop = await service.getApplication(SHOP, 'all');
      expect(shop).toMatchObject({
        hasHiddenParts: false,
        summary: {
          entityRef: SHOP,
          compliance: 'non-compliant',
          policies: { pass: 2, fail: 1, notEvaluated: 0 },
          failing: { critical: 1 },
          vulnerabilities: { high: 1 },
        },
      });
      expect(shop?.parts.map(p => [p.entityRef, p.compliance])).toEqual([
        [SHOP, 'not-applicable'],
        [API, 'compliant'],
        [WORKER, 'compliant'],
        [DB, 'non-compliant'],
      ]);
      const api = await service.getApplication(API, 'all');
      expect(api?.parts.map(p => p.entityRef)).toEqual([API, DB]);
    });

    it('says that parts are hidden, and nothing about them', async () => {
      const { list, report, service, sync } = await setUp(databaseId);
      await report(API, { CODE: 'pass' });
      await report(WORKER, { CODE: 'pass' });
      const before = [
        await service.getApplication(SHOP, asDev),
        await service.getOverview(asDev),
      ];
      expect(before[0]).toMatchObject({
        hasHiddenParts: true,
        summary: { compliance: 'incomplete', policies: { pass: 2 } },
      });
      expect(JSON.stringify(before)).not.toContain(DB);
      expect(before[1]).toMatchObject({
        isLimited: true,
        entities: expect.arrayContaining([
          expect.objectContaining({ kind: 'System', incomplete: 1 }),
          expect.objectContaining({ kind: 'Resource', notApplicable: 0 }),
        ]),
      });

      // Whatever is found in the hidden part changes nothing.
      await report(DB, { BACKUPS: 'fail' });
      await expect(
        Promise.all([
          service.getApplication(SHOP, asDev),
          service.getOverview(asDev),
        ]),
      ).resolves.toEqual(before);
      for (const entity of [{}, { entityRef: DB }, { applicationRef: SHOP }]) {
        expect((await list({}, entity, asDev)).totalCount).toBe(0);
        expect((await list({}, entity)).totalCount).toBe(1);
      }
      expect(await service.getEntity(DB, asDev)).toBeUndefined();
      expect(await service.getApplication(SHOP, asNobody)).toBeUndefined();

      // Once it is gone from the catalog, nothing is hidden.
      await sync([SHOP, API, WORKER]);
      await expect(service.getApplication(SHOP, asDev)).resolves.toMatchObject({
        hasHiddenParts: false,
        summary: { compliance: 'compliant' },
      });
      expect((await list()).totalCount).toBe(0);
    });

    it('follows combined permission conditions', async () => {
      const { report, service } = await setUp(databaseId);
      await report(DB, { BACKUPS: 'fail' });
      const asOps: SecurityEntityAccess = {
        rule: 'entityOwner',
        claims: [OPS],
      };
      const sees = async (access: SecurityEntityAccess) =>
        Boolean(await service.getEntity(DB, access));
      await expect(sees({ anyOf: [asDev, asOps] })).resolves.toBe(true);
      await expect(sees({ allOf: [asDev, asOps] })).resolves.toBe(false);
      await expect(sees({ not: asDev })).resolves.toBe(true);
      await expect(sees({ not: asOps })).resolves.toBe(false);
      await expect(sees({ not: asNobody })).resolves.toBe(true);
    });

    it('counts the same in the overview as in the list', async () => {
      const { cve, list, report, service } = await setUp(databaseId);
      const vulnerabilities = [cve('CVE-2026-0001', 'high')];
      await report(API, { CODE: 'fail' }, { vulnerabilities });
      await report(WORKER, { CODE: 'pass' }, { vulnerabilities });
      await report(DB, { BACKUPS: 'fail', DRAFT: 'fail', CODE: 'fail' });

      const overview = await service.getOverview('all');
      expect(overview).toEqual({
        isLimited: false,
        entities: [
          ['Component', 0, 2, 0, 0],
          ['System', 0, 1, 0, 0],
          ['API', 0, 0, 0, 0],
          ['Resource', 0, 1, 0, 1],
        ].map(([kind, compliant, nonCompliant, incomplete, notApplicable]) => ({
          kind,
          compliant,
          nonCompliant,
          incomplete,
          notApplicable,
        })),
        openFindings: { critical: 1, high: 3, medium: 0, low: 0, unknown: 0 },
        exemptFindings: 0,
        exemptVulnerabilities: 0,
        vulnerabilities: {
          critical: 0,
          high: 1,
          medium: 0,
          low: 0,
          unknown: 0,
        },
      });
      for (const [severity, count] of Object.entries(overview.openFindings)) {
        const { totalCount } = await list({ severities: [severity as any] });
        expect(totalCount).toBe(count);
      }
      await expect(service.getOverview(asNobody)).resolves.toMatchObject({
        isLimited: true,
        openFindings: { critical: 0, high: 0 },
        vulnerabilities: { high: 0 },
      });
    });

    it('lists the entities that the overview counts, worst first', async () => {
      const { report, service } = await setUp(databaseId);
      await report(API, { CODE: 'fail' });
      await report(WORKER, { CODE: 'pass' });
      await report(DB, { BACKUPS: 'fail' });
      const entities = async (
        options: Partial<ListEntitiesOptions> = {},
      ): Promise<string[]> => {
        const { items, totalCount } = await service.listEntities({
          access: 'all',
          limit: 100,
          offset: 0,
          ...options,
        });
        expect(totalCount).toBeGreaterThanOrEqual(items.length);
        return items.map(item => item.entityRef);
      };

      // The first two have a critical and a high failure, with their parts.
      expect(await entities()).toEqual([API, SHOP, WORKER, DB, BUCKET]);
      expect(await entities({ limit: 2, offset: 1 })).toEqual([SHOP, WORKER]);

      for (const access of ['all', asDev] as const) {
        const overview = await service.getOverview(access);
        for (const { kind, ...counts } of overview.entities) {
          for (const [compliance, count] of [
            ['compliant', counts.compliant],
            ['non-compliant', counts.nonCompliant],
            ['incomplete', counts.incomplete],
            ['not-applicable', counts.notApplicable],
          ] as const) {
            const { totalCount } = await service.listEntities({
              access,
              kinds: [kind],
              compliance: [compliance],
              limit: 1,
              offset: 0,
            });
            expect([kind, compliance, totalCount]).toEqual([
              kind,
              compliance,
              count,
            ]);
          }
        }
      }

      // Filters are about the entity itself, and don't leave out its parts.
      expect(await entities({ ownerRefs: [OPS] })).toEqual([DB, BUCKET]);
      expect(await entities({ types: ['Worker'] })).toEqual([WORKER]);
      const { items } = await service.listEntities({
        access: 'all',
        types: ['worker'],
        limit: 1,
        offset: 0,
      });
      expect(items[0]).toMatchObject({ failing: { critical: 1 } });
      expect(await entities({ kinds: ['System', 'Resource'] })).toEqual([
        SHOP,
        DB,
        BUCKET,
      ]);

      // Nothing that the caller may not see, nor what it would add.
      expect(await entities({ access: asNobody })).toEqual([]);
      expect(await entities({ access: asDev })).toEqual([API, SHOP, WORKER]);
      expect(await entities({ access: asDev, ownerRefs: [OPS] })).toEqual([]);
      const hidden = await service.listEntities({
        access: asDev,
        types: ['worker'],
        limit: 1,
        offset: 0,
      });
      expect(hidden.items[0]).toMatchObject({
        compliance: 'incomplete',
        failing: { critical: 0 },
      });
    });

    it('filters, sorts and pages findings', async () => {
      const { cve, list, report } = await setUp(databaseId);
      await report(API, { CODE: 'fail' }, { completedAt: daysAgo(50) });
      await report(DB, { BACKUPS: 'fail' }, { completedAt: daysAgo(10) });
      await report(
        WORKER,
        {},
        {
          scope: 'deps',
          completedAt: daysAgo(20),
          vulnerabilities: [
            cve('CVE-2026-0001', 'low', ['GHSA-aaaa-bbbb-cccc']),
            cve('CVE-2026-0002', 'critical'),
          ],
        },
      );
      const [code, backups, low, critical] = [
        'CODE api',
        'BACKUPS db',
        'CVE-2026-0001 worker',
        'CVE-2026-0002 worker',
      ];
      const names = async (...args: Parameters<typeof list>) =>
        (await list(...args)).names;

      await expect(names()).resolves.toEqual([critical, backups, code, low]);
      const oldest = await names({ sort: 'oldest' });
      expect([oldest[0], oldest[3]]).toEqual([code, backups]);
      expect((await names({ sort: 'newest' }))[0]).toBe(backups);
      await expect(list({ limit: 2, offset: 1 })).resolves.toMatchObject({
        names: [backups, code],
        totalCount: 4,
      });

      const filters: Array<[Parameters<typeof list>, string[]]> = [
        [[{ type: 'policy' }], [backups, code]],
        [[{ type: 'vulnerability' }], [critical, low]],
        [[{ severities: ['critical', 'low'] }], [critical, backups, low]],
        [[{ policyId: 'code' }], [code]],
        [[{ vulnerabilityId: 'ghsa-AAAA-bbbb-cccc' }], [low]],
        [[{ vulnerabilityId: 'cve-2026-0002' }], [critical]],
        [[{ firstSeenBefore: daysAgo(30) }], [code]],
        [[{}, { entityRef: 'Component:default/API' }], [code]],
        [
          [{}, { applicationRef: API }],
          [backups, code],
        ],
        [[{}, { ownerRefs: [OPS] }], [backups]],
        [
          [{}, { kind: 'Component' }],
          [critical, code, low],
        ],
        [
          [{}, { types: ['Worker', 'database'] }],
          [critical, backups, low],
        ],
        [[{ state: 'resolved' }], []],
      ];
      for (const [args, expected] of filters) {
        await expect(names(...args)).resolves.toEqual(expected);
      }

      await report(API, { CODE: 'pass' });
      const { items } = await list({ state: 'resolved' });
      expect(items).toEqual([
        expect.objectContaining({
          type: 'policy',
          state: 'resolved',
          severity: 'high',
          policy: expect.objectContaining({ id: 'CODE' }),
          resolvedAt: expect.any(String),
        }),
      ]);
    });
  });
});
