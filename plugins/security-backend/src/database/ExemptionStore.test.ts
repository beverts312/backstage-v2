import { TestDatabaseId, TestDatabases } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import {
  ExemptionState,
  PolicyTarget,
} from '@beverts312/backstage-plugin-security-common';
import { SecurityEntityAccess } from '../permissions';
import { PostureService } from '../posture/PostureService';
import { EntityStore } from './EntityStore';
import {
  ExemptionDecision,
  ExemptionInput,
  ExemptionStore,
  ListExemptionsOptions,
  readMaxExemptionMs,
} from './ExemptionStore';
import { applyDatabaseMigrations } from './migrations';
import { PolicyStore } from './PolicyStore';
import { PostureStore } from './PostureStore';
import { ReportStore } from './ReportStore';

jest.setTimeout(60_000);

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2027-01-15T12:00:00Z').getTime();
const APP = 'component:default/app';
const DB = 'resource:default/db';
const OWNER = 'user:default/owner';
const ADMIN = 'user:default/admin';
const DEV = 'group:default/dev';
const asDev: SecurityEntityAccess = { rule: 'entityOwner', claims: [DEV] };

const inDays = (days: number) => new Date(NOW + days * DAY);

describe('ExemptionStore', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  beforeEach(() => {
    jest.useFakeTimers({
      now: NOW,
      doNotFake: [
        'nextTick',
        'setImmediate',
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'queueMicrotask',
        'performance',
        'hrtime',
      ],
    });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  async function setUp(databaseId: TestDatabaseId) {
    const knex = await databases.init(databaseId);
    await applyDatabaseMigrations(knex);
    await new EntityStore(knex).applySnapshot({
      startedAt: inDays(1),
      entities: [
        { entityRef: APP, ownerRefs: [DEV], type: 'service' },
        {
          entityRef: DB,
          ownerRefs: ['group:default/ops'],
          type: 'database',
          vendor: 'aws',
        },
      ],
      members: [{ applicationRef: APP, entityRef: DB }],
    });

    const policies = new PolicyStore(knex);
    const addPolicy = async (id: string, targets: PolicyTarget[]) => {
      await policies.createPolicy(id, {
        authorRef: ADMIN,
        content: {
          name: `Name of ${id}`,
          category: 'Test',
          severity: 'high',
          description: 'Test',
          remediation: '',
          targets,
          aliases: [],
        },
      });
      await policies.changeState(id, {
        state: 'enabled',
        baseRevision: 1,
        authorRef: ADMIN,
      });
    };
    await addPolicy('CODE', [{ kind: 'Component' }]);
    await addPolicy('BACKUPS', [
      { kind: 'Resource', type: 'database', vendor: 'aws' },
    ]);

    const reports = new ReportStore(knex);
    const report = (
      entityRef: string,
      policyIds: string[],
      cves: Array<{ id: string; aliases?: string[] }> = [],
      scope = 'all',
    ) =>
      reports.record({
        entityRef,
        source: 'scanner',
        scope,
        status: 'succeeded',
        completedAt: new Date(),
        results: policyIds.map(policyId => ({ policyId, result: 'fail' })),
        vulnerabilities: cves.map(cve => ({
          aliases: [],
          links: [],
          severity: 'high',
          package: 'openssl',
          ...cve,
        })),
      });
    await report(APP, ['CODE'], [{ id: 'CVE-2026-0001' }]);
    await report(DB, ['BACKUPS'], [{ id: 'CVE-2026-0001' }]);

    const store = new ExemptionStore(knex, { maxDurationMs: 90 * DAY });
    const request = (input: Partial<ExemptionInput> = {}) =>
      store.request(
        {
          entityRef: APP,
          ...(input.vulnerabilityId === undefined && { policyId: 'code' }),
          reason: 'accepted-risk',
          comment: 'We know',
          endsAt: inDays(30),
          ...input,
        },
        OWNER,
      );
    const decide = (
      id: string,
      decision: ExemptionDecision,
      access: SecurityEntityAccess = 'all',
    ) =>
      store.decide(id, {
        entities: { access },
        decision,
        authorRef: ADMIN,
        comment: `To ${decision}`,
      });
    const list = async (
      options: Partial<ListExemptionsOptions> = {},
      entity: object = {},
    ) =>
      store.listExemptions({
        entities: { access: 'all', ...entity },
        sort: 'newest',
        limit: 100,
        offset: 0,
        ...options,
      });
    const posture = new PostureService({
      store: new PostureStore(knex),
      staleAfterMs: 1000 * DAY,
    });
    const statusOf = async (entityRef: string) =>
      (await posture.getEntity(entityRef, 'all'))?.policies.map(p => p.status);
    return {
      decide,
      knex,
      list,
      policies,
      posture,
      report,
      request,
      statusOf,
    };
  }

  describe.each(databases.eachSupportedId())('on %s', databaseId => {
    it('counts only once approved and between its dates, by itself', async () => {
      const { decide, list, request, statusOf } = await setUp(databaseId);
      const requested = await request({
        startsAt: inDays(10),
        endsAt: inDays(20),
      });
      expect(requested).toEqual({
        id: expect.any(String),
        entityRef: APP,
        policy: {
          id: 'CODE',
          name: 'Name of CODE',
          category: 'Test',
          severity: 'high',
        },
        reason: 'accepted-risk',
        state: 'requested',
        startsAt: inDays(10).toISOString(),
        endsAt: inDays(20).toISOString(),
        steps: [
          {
            action: 'request',
            authorRef: OWNER,
            comment: 'We know',
            createdAt: inDays(0).toISOString(),
          },
        ],
      });

      const at = async (time: Date) => {
        jest.setSystemTime(time);
        const { items } = await list();
        return [items[0].state, (await statusOf(APP))?.[0]];
      };
      await expect(at(inDays(5))).resolves.toEqual(['requested', 'fail']);
      const approved = await decide(requested.id, 'approve');
      expect(approved.state).toBe('scheduled');
      expect(approved.steps).toEqual([
        expect.objectContaining({ action: 'request', authorRef: OWNER }),
        {
          action: 'approve',
          authorRef: ADMIN,
          comment: 'To approve',
          createdAt: inDays(5).toISOString(),
        },
      ]);
      const first = inDays(10).getTime();
      const end = inDays(20).getTime();
      const states = [];
      for (const time of [first - 1, first, end - 1, end]) {
        states.push(await at(new Date(time)));
      }
      expect(states).toEqual([
        ['scheduled', 'fail'],
        ['active', 'exempt'],
        ['active', 'exempt'],
        ['ended', 'fail'],
      ]);
    });

    it('ends a request that nobody decided about', async () => {
      const { decide, list, request, statusOf } = await setUp(databaseId);
      const { id } = await request();
      jest.setSystemTime(inDays(31));
      expect((await list()).items[0].state).toBe('ended');
      await expect(decide(id, 'approve')).rejects.toThrow('as it is ended');
      await expect(statusOf(APP)).resolves.toEqual(['fail']);
      await expect(request({ endsAt: inDays(60) })).resolves.toBeDefined();
    });

    it('stops counting when it is revoked, and never counts when rejected', async () => {
      const { decide, request, statusOf } = await setUp(databaseId);
      const rejected = await request();
      await expect(decide(rejected.id, 'revoke')).rejects.toThrow(
        "Can't revoke this exemption, as it is requested",
      );
      expect((await decide(rejected.id, 'reject')).state).toBe('rejected');
      await expect(statusOf(APP)).resolves.toEqual(['fail']);

      const { id } = await request();
      await decide(id, 'approve');
      await expect(statusOf(APP)).resolves.toEqual(['exempt']);
      const revoked = await decide(id, 'revoke');
      expect(revoked.state).toBe('revoked');
      expect(revoked.steps.map(step => step.action)).toEqual([
        'request',
        'approve',
        'revoke',
      ]);
      await expect(statusOf(APP)).resolves.toEqual(['fail']);
      for (const decision of ['approve', 'reject', 'revoke'] as const) {
        await expect(decide(id, decision)).rejects.toThrow('as it is revoked');
      }
    });

    it('decides once, whoever is first', async () => {
      const { decide, request } = await setUp(databaseId);
      const { id } = await request();
      const results = await Promise.allSettled([
        decide(id, 'approve'),
        decide(id, 'reject'),
      ]);
      expect(results.map(result => result.status).sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
    });

    it('takes one request at a time for the same thing', async () => {
      const { decide, request } = await setUp(databaseId);
      const results = await Promise.allSettled([request(), request()]);
      const made = results.flatMap(r =>
        r.status === 'fulfilled' ? [r.value] : [],
      );
      expect(made).toHaveLength(1);
      expect(results).toContainEqual({
        status: 'rejected',
        reason: expect.objectContaining({ name: 'ConflictError' }),
      });
      await expect(
        request({ vulnerabilityId: 'CVE-2026-0001' }),
      ).resolves.toBeDefined();
      // To go on after the one that counts now.
      await decide(made[0].id, 'approve');
      await expect(
        request({ startsAt: inDays(30), endsAt: inDays(60) }),
      ).resolves.toMatchObject({ state: 'requested' });
    });

    it('refuses what makes no sense', async () => {
      const { policies, request } = await setUp(databaseId);
      const message = (input: Partial<ExemptionInput>) =>
        request(input).then(
          () => 'fine',
          error => error.message,
        );
      await expect(message({ policyId: 'none' })).resolves.toContain(
        "There is no policy 'none'",
      );
      await expect(message({ policyId: 'BACKUPS' })).resolves.toContain(
        "doesn't apply to",
      );
      await expect(
        message({ entityRef: DB, vulnerabilityId: 'CVE-2026-9999' }),
      ).resolves.toContain('was not found in');
      await expect(message({ entityRef: 'api:default/x' })).resolves.toContain(
        'There is no entity',
      );
      await expect(message({ endsAt: inDays(-1) })).resolves.toContain(
        'Must be in the future',
      );
      await expect(message({ endsAt: inDays(92) })).resolves.toBe(
        'endsAt: An exemption can last at most 90 days',
      );
      await policies.changeState('CODE', {
        state: 'retired',
        baseRevision: 2,
        authorRef: ADMIN,
      });
      await expect(message({})).resolves.toContain('is retired');
    });

    it('starts now at the earliest, and has its last day in full', async () => {
      const { request } = await setUp(databaseId);
      await expect(
        request({ startsAt: inDays(-10), endsAt: inDays(90.9) }),
      ).resolves.toMatchObject({ startsAt: inDays(0).toISOString() });
    });

    it('applies to one entity, and keeps exempt CVEs apart', async () => {
      const { decide, posture, report, request, statusOf } = await setUp(
        databaseId,
      );
      const findings = async (exempt?: boolean) =>
        (
          await posture.listFindings({
            entities: { access: 'all' },
            state: 'open',
            sort: 'severity',
            limit: 100,
            offset: 0,
            exempt,
          })
        ).items.map(
          item =>
            `${item.policy?.id ?? item.vulnerability?.id} ${item.entityRef} ${
              item.exemptUntil ?? '-'
            }`,
        );
      const approve = async (input: Partial<ExemptionInput>) =>
        decide((await request(input)).id, 'approve');

      await report(DB, [], [{ id: 'GHSA-aaaa-bbbb-cccc' }], 'more');
      await approve({
        entityRef: DB,
        vulnerabilityId: 'cve-2026-0001',
        reason: 'false-positive',
      });
      const until = inDays(30).toISOString();
      await expect(findings(true)).resolves.toEqual([
        `CVE-2026-0001 ${DB} ${until}`,
      ]);
      const others = await findings(false);
      expect(others.sort()).toEqual([
        `BACKUPS ${DB} -`,
        `CODE ${APP} -`,
        `CVE-2026-0001 ${APP} -`,
        `GHSA-aaaa-bbbb-cccc ${DB} -`,
      ]);
      await expect(findings()).resolves.toHaveLength(5);
      await expect(statusOf(DB)).resolves.toEqual(['fail']);

      const db = await posture.getEntity(DB, 'all');
      expect(db?.summary).toMatchObject({
        vulnerabilities: { high: 1 },
        exemptVulnerabilities: 1,
      });
      // It still counts where it isn't exempt.
      const app = await posture.getApplication(APP, 'all');
      expect(app?.summary).toMatchObject({
        vulnerabilities: { high: 2 },
        exemptVulnerabilities: 0,
      });

      await approve({});
      await approve({ entityRef: DB, policyId: 'BACKUPS' });
      await approve({ vulnerabilityId: 'CVE-2026-0001' });
      expect((await posture.getApplication(APP, 'all'))?.summary).toMatchObject(
        {
          compliance: 'compliant',
          policies: { exempt: 2, fail: 0 },
          failing: { high: 0 },
          vulnerabilities: { high: 1 },
          exemptVulnerabilities: 1,
        },
      );
      await expect(posture.getOverview('all')).resolves.toMatchObject({
        openFindings: { high: 1 },
        exemptFindings: 4,
        vulnerabilities: { high: 1 },
        exemptVulnerabilities: 1,
      });
      await expect(posture.getOverview(asDev)).resolves.toMatchObject({
        openFindings: { high: 0 },
        exemptFindings: 2,
        exemptVulnerabilities: 1,
      });
    });

    it('stays with a vulnerability that gets another ID', async () => {
      const { decide, list, posture, report, request } = await setUp(
        databaseId,
      );
      await report(APP, [], [{ id: 'GHSA-aaaa-bbbb-cccc' }], 'more');
      const { id } = await request({ vulnerabilityId: 'GHSA-aaaa-bbbb-cccc' });
      await decide(id, 'approve');
      await report(
        DB,
        [],
        [{ id: 'CVE-2026-0002', aliases: ['GHSA-aaaa-bbbb-cccc'] }],
        'more',
      );
      const { items } = await list({ vulnerabilityId: 'GHSA-aaaa-bbbb-cccc' });
      expect(items).toMatchObject([{ vulnerability: { id: 'CVE-2026-0002' } }]);
      const app = await posture.getEntity(APP, 'all');
      expect(app?.summary.exemptVulnerabilities).toBe(1);
    });

    it('lists by state, what it is about and when it ends', async () => {
      const { decide, list, request } = await setUp(databaseId);
      const add = async (
        minute: number,
        input: Partial<ExemptionInput>,
        ...decisions: ExemptionDecision[]
      ) => {
        jest.setSystemTime(NOW + minute * 60_000);
        const { id } = await request(input);
        for (const decision of decisions) {
          await decide(id, decision);
        }
        return id;
      };
      const ids: Record<ExemptionState, string> = {
        ended: await add(0, { endsAt: inDays(1) }, 'approve'),
        rejected: await add(1, {}, 'reject'),
        revoked: await add(2, {}, 'approve', 'revoke'),
        active: await add(3, { endsAt: inDays(20) }, 'approve'),
        scheduled: await add(4, { startsAt: inDays(20) }, 'approve'),
        requested: await add(5, { entityRef: DB, policyId: 'BACKUPS' }),
      };
      jest.setSystemTime(inDays(2));
      const names = async (
        options: Partial<ListExemptionsOptions>,
        entity?: object,
      ) =>
        (await list(options, entity)).items.map(
          item =>
            Object.entries(ids).find(([, id]) => id === item.id)?.[0] ?? '',
        );
      for (const state of Object.keys(ids) as ExemptionState[]) {
        await expect(names({ states: [state] })).resolves.toEqual([state]);
        const { items } = await list({ states: [state] });
        expect(items[0].state).toBe(state);
      }
      await expect(names({ limit: 3 })).resolves.toEqual([
        'requested',
        'scheduled',
        'active',
      ]);
      await expect(
        names({
          states: ['active', 'scheduled'],
          sort: 'ending',
          endsBefore: inDays(25),
        }),
      ).resolves.toEqual(['active']);
      await expect(names({ policyId: 'backups' })).resolves.toEqual([
        'requested',
      ]);
      await expect(names({}, { entityRef: DB })).resolves.toEqual([
        'requested',
      ]);
      await expect(names({}, { applicationRef: APP })).resolves.toHaveLength(6);
      await expect(names({}, { access: asDev })).resolves.toHaveLength(5);
      expect((await list({ limit: 2, offset: 4 })).totalCount).toBe(6);
    });

    it('hides those of entities that the caller may not see', async () => {
      const { decide, request } = await setUp(databaseId);
      const { id } = await request({ entityRef: DB, policyId: 'BACKUPS' });
      await expect(decide(id, 'approve', asDev)).rejects.toThrow(
        `There is no exemption '${id}'`,
      );
      await expect(decide('x', 'approve')).rejects.toThrow(
        "There is no exemption 'x'",
      );
    });
  });

  it('reads the longest duration, a year by default', () => {
    const read = (config: object) =>
      readMaxExemptionMs(new ConfigReader({ security: config })) / DAY;
    expect(read({})).toBe(366);
    expect(read({ exemptions: { maxDuration: { days: 90 } } })).toBe(90);
  });
});
