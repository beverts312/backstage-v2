import { parseEntityYaml } from '@backstage/plugin-catalog-node';
import {
  exemptionCommentSchema,
  exemptionRequestSchema,
  frameworkContentSchema,
  frameworkIdSchema,
  policyContentSchema,
  policyIdSchema,
  reportSchema,
} from '@beverts312/backstage-plugin-security-common';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  loadSeedExemptions,
  loadSeedFrameworks,
  loadSeedPolicies,
  loadSeedScans,
  toExemptionRequest,
  toReport,
} from './securityData';

const policies = loadSeedPolicies();
const scans = loadSeedScans();

const entities = ['catalog.yaml', 'cloud-resources.yaml'].flatMap(name => {
  const target = resolve(__dirname, '../../examples', name);
  return [
    ...parseEntityYaml(readFileSync(target), { type: 'file', target }),
  ].flatMap(result => (result.type === 'entity' ? [result.entity] : []));
});

const names = policies.flatMap(({ id, aliases }) => [id, ...aliases]);

describe('security seed data', () => {
  it.each(policies.map(policy => [policy.id, policy] as const))(
    '%s is a valid policy',
    (_, { id, state, ...content }) => {
      expect(policyIdSchema.safeParse(id).success).toBe(true);
      expect(policyContentSchema.safeParse(content).error?.issues).toBe(
        undefined,
      );
      expect(['draft', 'enabled', 'disabled', 'retired']).toContain(state);
    },
  );

  it('has unique IDs and aliases, and every state', () => {
    expect(new Set(names.map(name => name.toLowerCase())).size).toBe(
      names.length,
    );
    expect(new Set(policies.map(policy => policy.state)).size).toBe(4);
  });

  it.each(
    scans.map(
      scan =>
        [
          `${scan.source} ${Object.values(scan.target)} ${scan.daysAgo}`,
          scan,
        ] as const,
    ),
  )('%s is a valid report, for one entity and known policies', (_, scan) => {
    expect(reportSchema.safeParse(toReport(scan)).error?.issues).toBe(
      undefined,
    );
    const { externalId, githubRepo } = scan.target;
    const matches = entities.filter(entity =>
      externalId
        ? entity.spec?.externalId === externalId
        : entity.metadata.annotations?.['github.com/project-slug'] ===
          githubRepo,
    );
    expect(matches).toHaveLength(1);

    for (const { id } of scan.policies ?? []) {
      const policy = policies.find(p => p.aliases.includes(id))!;
      expect(policy).toBeDefined();
      const { kind, spec } = matches[0];
      expect(
        policy.targets.some(
          target =>
            target.kind === kind &&
            (!target.type || target.type === spec?.type) &&
            (!target.vendor || target.vendor === spec?.vendor),
        ),
      ).toBe(true);
    }
  });

  it.each(
    loadSeedExemptions().map(
      item =>
        [
          `${item.policyId ?? item.vulnerabilityId} ${item.entityRef}`,
          item,
        ] as const,
    ),
  )('%s is a valid exemption, for something that was reported', (_, item) => {
    expect(
      exemptionRequestSchema.safeParse(toExemptionRequest(item)).error?.issues,
    ).toBe(undefined);
    for (const { comment } of item.decisions ?? []) {
      expect(exemptionCommentSchema.safeParse(comment).success).toBe(true);
    }
    const entity = entities.find(
      ({ kind, metadata }) =>
        `${kind.toLowerCase()}:default/${metadata.name}` === item.entityRef,
    )!;
    expect(entity).toBeDefined();
    const { aliases = [] } = policies.find(p => p.id === item.policyId) ?? {};
    const isReported = scans.some(({ target, ...scan }) => {
      const isTarget = target.externalId
        ? target.externalId === entity.spec?.externalId
        : target.githubRepo ===
          entity.metadata.annotations?.['github.com/project-slug'];
      return (
        isTarget &&
        (scan.policies?.some(
          ({ id, result }) => aliases.includes(id) && result === 'fail',
        ) ||
          scan.vulnerabilities?.some(v =>
            [v.id, ...(v.aliases ?? [])].includes(item.vulnerabilityId ?? ''),
          ))
      );
    });
    expect(isReported).toBe(true);
  });

  it.each(loadSeedFrameworks().map(item => [item.id, item] as const))(
    '%s is a valid framework, for known policies',
    (_, { id, ...content }) => {
      expect(frameworkIdSchema.safeParse(id).success).toBe(true);
      expect(frameworkContentSchema.safeParse(content).error?.issues).toBe(
        undefined,
      );
      const ids = policies.map(policy => policy.id);
      expect(ids).toEqual(
        expect.arrayContaining(content.controls.flatMap(c => c.policies)),
      );
    },
  );

  it('has only vulnerabilities that can not be real', () => {
    const ids = scans.flatMap(scan =>
      (scan.vulnerabilities ?? []).flatMap(v => [v.id, ...(v.aliases ?? [])]),
    );
    expect(ids.filter(id => !/^(CVE-1900-|GHSA-fake-fake-)/.test(id))).toEqual(
      [],
    );
  });
});
