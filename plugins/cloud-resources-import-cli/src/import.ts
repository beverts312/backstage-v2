import {
  CloudProvider,
  GithubClient,
  ImportConfig,
  ImportLogger,
  ImportPlan,
  PublishResult,
  applyPlanToDirectory,
  discoverResources,
  planImport,
  publishPlan,
  readGithubRepoFiles,
  readRepoFiles,
} from '@beverts312/backstage-plugin-cloud-resources-import';

/** Where the entity files are read from, and written to. */
export type Target =
  | { kind: 'github'; client: GithubClient }
  | { kind: 'directory'; dir: string };

export interface RunImportOptions {
  config: ImportConfig;
  providers: CloudProvider[];
  target: Target;
  /** Make the changes, instead of only planning them. */
  apply: boolean;
  allowMassDelete?: boolean;
  logger: ImportLogger;
  /** Called with the plan before anything is changed. */
  onPlan?: (plan: ImportPlan) => void;
}

/** Nothing was found, which is more likely a problem with the credentials. */
export class NoResourcesError extends Error {}

/** Plan an import and, with `apply`, make its changes. */
export async function runImport(
  options: RunImportOptions,
): Promise<{ plan: ImportPlan; published?: PublishResult }> {
  const { config, providers, target, allowMassDelete, logger } = options;

  const discovery = await discoverResources({ config, providers, logger });
  // With nothing found, the plan is empty, which closes the open pull request.
  if (!discovery.resources.length) {
    throw new NoResourcesError(
      'Found no resources, so nothing was changed. Check what the credentials can see.',
    );
  }

  let files;
  let baseSha: string | undefined;
  if (target.kind === 'github') {
    ({ files, sha: baseSha } = await readGithubRepoFiles({
      client: target.client,
      repo: config.repo,
    }));
  } else {
    files = await readRepoFiles(target.dir, config.repo.path);
  }
  const plan = planImport({ config, discovery, files, allowMassDelete });
  options.onPlan?.(plan);

  if (!options.apply) return { plan };
  if (target.kind === 'directory') {
    await applyPlanToDirectory(plan, target.dir);
    return { plan };
  }
  const published = await publishPlan({
    client: target.client,
    config,
    plan,
    baseSha,
    logger,
  });
  return { plan, published };
}
