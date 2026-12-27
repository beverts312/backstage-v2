import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  CloudProvider,
  GithubClient,
  ImportPlan,
  PlanSummaryRow,
  PublishResult,
  discoverResources,
  parseImportConfig,
  planImport,
  publishPlan,
  readGithubRepoFiles,
  summarizePlan,
} from '@beverts312/backstage-plugin-cloud-resources-import';
import { ApplicationFailure } from '@temporalio/common';
import { parse } from 'yaml';
import type { CloudImportInput } from '../types';
import { withHeartbeat } from './context';

export interface CloudImportDeps {
  importsDir: string;
  providers: CloudProvider[];
  github: GithubClient;
}

export interface CloudImportResult {
  summary: PlanSummaryRow[];
  failedScopes: ImportPlan['failedScopes'];
  warnings: string[];
  publish: PublishResult | { status: 'dry-run' };
}

export function createCloudImportActivities(deps: CloudImportDeps) {
  const { importsDir, providers, github } = deps;

  async function loadConfig(name: string) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) {
      throw ApplicationFailure.nonRetryable(
        `Invalid import config name: ${name}`,
        'ImportConfigError',
      );
    }
    try {
      const text = await readFile(join(importsDir, `${name}.yaml`), 'utf8');
      return parseImportConfig(parse(text));
    } catch (e) {
      throw ApplicationFailure.nonRetryable(
        `Could not load the import config "${name}": ${(e as Error).message}`,
        'ImportConfigError',
      );
    }
  }

  return {
    /**
     * Discover cloud resources and put the changes in the config's pull
     * request. One activity, because a plan can be bigger than Temporal lets
     * activities return, and publishing the same plan twice changes nothing.
     */
    async importCloudResources(
      input: CloudImportInput,
    ): Promise<CloudImportResult> {
      return withHeartbeat(async ({ signal, logger }) => {
        const config = await loadConfig(input.config);
        const discovery = await discoverResources({
          config,
          providers,
          logger,
          signal,
        });
        // An empty plan closes the open pull request, which is wrong when
        // nothing could be scanned, such as with an expired token.
        const failures = discovery.sources.flatMap(source => source.failures);
        if (failures.length && !discovery.resources.length) {
          throw new Error(
            `Found no resources, and ${failures.length} scope(s) failed: ${failures[0].error.message}`,
          );
        }
        const { files, sha } = await readGithubRepoFiles({
          client: github,
          repo: config.repo,
        });
        const plan = planImport({
          config,
          discovery,
          files,
          allowMassDelete: input.allowMassDelete,
        });
        signal.throwIfAborted();
        return {
          summary: summarizePlan(plan),
          failedScopes: plan.failedScopes,
          warnings: plan.warnings,
          publish: input.dryRun
            ? { status: 'dry-run' }
            : await publishPlan({
                client: github,
                config,
                plan,
                baseSha: sha,
                logger,
              }),
        };
      });
    },
  };
}
