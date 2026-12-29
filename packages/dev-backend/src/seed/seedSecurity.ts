import {
  coreServices,
  createBackendModule,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { RELATION_MEMBER_OF } from '@backstage/catalog-model';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  DefaultApiClient,
  PolicyState,
} from '@beverts312/backstage-plugin-security-common';
import { mockServiceToken, mockUserToken } from '../users';
import {
  loadSeedExemptions,
  loadSeedFrameworks,
  loadSeedPolicies,
  loadSeedScans,
  SeedExemption,
  SeedFramework,
  SeedPolicy,
  SeedScan,
  toExemptionRequest,
  toReport,
} from './securityData';
import { json, waitFor } from './util';

/** Creates the example policies; a security admin in examples/org.yaml. */
const SEED_ADMIN = 'user:default/admin';

/**
 * Adds the example policies and frameworks as the admin, then sends the example
 * reports as their scanners, and requests and decides about the example
 * exemptions. Does nothing if there are policies already.
 */
export async function seedSecurity(options: {
  client: DefaultApiClient;
  logger: LoggerService;
  policies?: SeedPolicy[];
  frameworks?: SeedFramework[];
  scans?: SeedScan[];
  exemptions?: SeedExemption[];
}) {
  const { client, logger } = options;
  const policies = options.policies ?? loadSeedPolicies();
  const frameworks = options.frameworks ?? loadSeedFrameworks();
  const scans = options.scans ?? loadSeedScans();
  const exemptions = options.exemptions ?? loadSeedExemptions();
  const admin = { token: mockUserToken(SEED_ADMIN) };

  const existing = await json(
    await client.listPolicies({ query: { limit: 1 } }, admin),
  );
  if (existing.totalCount > 0) {
    logger.info('There are security policies already; not seeding them');
    return;
  }

  // Every change makes a revision, and has to be based on the last one.
  const revisions = new Map<string, number>();
  const setState = async (policyId: string, state: PolicyState) => {
    const baseRevision = revisions.get(policyId)!;
    const policy = await json(
      await client.changePolicyState(
        { path: { policyId }, body: { state, baseRevision } },
        admin,
      ),
    );
    revisions.set(policyId, policy.revision);
  };

  for (const { id, state, ...policy } of policies) {
    const created = await json(
      await client.createPolicy({ body: { id, policy } }, admin),
    );
    revisions.set(id, created.revision);
    if (state === 'enabled' || state === 'disabled') {
      await setState(id, state);
    }
  }

  for (const { id, ...framework } of frameworks) {
    await json(
      await client.createFramework({ body: { id, framework } }, admin),
    );
  }

  // Oldest first, as an older one is ignored after a newer one.
  const now = Date.now();
  for (const scan of [...scans].sort((a, b) => b.daysAgo - a.daysAgo)) {
    const target = Object.values(scan.target).join();
    const response = await waitFor(`${target} in the catalog`, async () => {
      const attempt = await client.createReport(
        { body: toReport(scan, now) },
        { token: mockServiceToken(scan.source) },
      );
      return attempt.status === 404 ? undefined : attempt;
    });
    await json(response);
  }

  for (const exemption of exemptions) {
    const { id } = await json(
      await client.requestExemption(
        { body: toExemptionRequest(exemption, now) },
        { token: mockUserToken(exemption.requestedBy) },
      ),
    );
    for (const decision of exemption.decisions ?? []) {
      await json(
        await client.decideExemption(
          { path: { exemptionId: id }, body: decision },
          admin,
        ),
      );
    }
  }

  // Last, as a retired policy takes no results.
  for (const { id, state } of policies) {
    if (state === 'retired') {
      await setState(id, state);
    }
  }
  logger.info(
    `Seeded ${policies.length} security policies, ${frameworks.length} frameworks, ${scans.length} reports and ${exemptions.length} exemptions`,
  );
}

/** Seeds the security plugin with example data once the backend has started. */
export const securitySeedModule = createBackendModule({
  pluginId: 'security',
  moduleId: 'dev-seed',
  register(reg) {
    reg.registerInit({
      deps: {
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        discovery: coreServices.discovery,
        lifecycle: coreServices.rootLifecycle,
        logger: coreServices.logger,
      },
      async init({ auth, catalog, discovery, lifecycle, logger }) {
        const client = new DefaultApiClient({
          discoveryApi: discovery,
          fetchApi: { fetch },
        });
        lifecycle.addStartupHook(() => {
          // The admin may create policies once the catalog has read their
          // group, a few seconds after startup.
          waitFor('the admin to be in the catalog', async () => {
            const admin = await catalog.getEntityByRef(SEED_ADMIN, {
              credentials: await auth.getOwnServiceCredentials(),
            });
            return Boolean(
              admin?.relations?.some(r => r.type === RELATION_MEMBER_OF),
            );
          })
            .then(() =>
              waitFor('the security plugin', async () => {
                const response = await client.getHealth({});
                return response.ok;
              }),
            )
            .then(() => seedSecurity({ client, logger }))
            .catch(error =>
              logger.error('Could not seed the security plugin', error),
            );
        });
      },
    });
  },
});
