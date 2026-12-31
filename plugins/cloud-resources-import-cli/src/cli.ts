import { readFile, stat } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  GithubClient,
  MassDeletionError,
  PublishResult,
  formatPlan,
  isEmptyPlan,
  parseImportConfig,
} from '@beverts312/backstage-plugin-cloud-resources-import';
import { Octokit } from '@octokit/core';
import { parse } from 'yaml';
import { Target, runImport } from './import';
import { LoadPackage, loadProviders } from './providers';

export const EXIT_NO_CHANGES = 0;
export const EXIT_ERROR = 1;
export const EXIT_CHANGES = 2;

const USAGE = `Import cloud resources into a catalog repo.

Usage:
  cloud-resources-import plan [options]   show what would change
  cloud-resources-import sync [options]   change it

Options:
  --config <file>      the import config (default: cloud-import.yaml)
  --dir <folder>       use a local checkout of the entity repo, not GitHub
  --allow-mass-delete  allow more deletions than deletion.maxDeletePercent
  -h, --help           show this

Only for plan:
  --json               print the plan as JSON

Only for sync:
  --pr                 open or update the pull request (default)
  --write              write to the local checkout (default: this folder)

GITHUB_TOKEN is needed unless a local checkout is used.

Exit codes: 0 no changes, 2 changes, 1 error.`;

/** A mistake in the arguments, so the usage helps. */
class UsageError extends Error {}

/** What tests replace. */
export interface CliDeps {
  env?: Record<string, string | undefined>;
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
  loadPackage?: LoadPackage;
  createClient?: (token: string) => GithubClient;
}

function parseArguments(argv: string[]) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        config: { type: 'string', default: 'cloud-import.yaml' },
        dir: { type: 'string' },
        json: { type: 'boolean', default: false },
        pr: { type: 'boolean', default: false },
        write: { type: 'boolean', default: false },
        'allow-mass-delete': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
  const { values, positionals } = parsed;
  if (values.help) return undefined;

  const [command, ...rest] = positionals;
  if ((command !== 'plan' && command !== 'sync') || rest.length) {
    throw new UsageError('Say what to do: plan or sync.');
  }
  if (command === 'plan' && (values.pr || values.write)) {
    throw new UsageError('plan changes nothing. Use sync for --pr or --write.');
  }
  if (command === 'sync') {
    if (values.json) throw new UsageError('--json is only for plan.');
    if (values.pr && values.write) {
      throw new UsageError('Use either --pr or --write.');
    }
    if (values.dir !== undefined && !values.write) {
      throw new UsageError('--dir needs --write, as pull requests use GitHub.');
    }
  }
  return {
    apply: command === 'sync',
    config: values.config,
    dir: values.dir ?? (values.write ? '.' : undefined),
    json: values.json,
    allowMassDelete: values['allow-mass-delete'],
  };
}

async function readConfig(file: string) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (e) {
    throw new Error(
      `Could not read the config ${file}: ${(e as Error).message}`,
    );
  }
  let raw;
  try {
    raw = parse(text);
  } catch (e) {
    throw new Error(`${file} isn't valid YAML: ${(e as Error).message}`);
  }
  return parseImportConfig(raw);
}

function describePublished(result: PublishResult): string {
  return result.status === 'nothing-to-do'
    ? 'There is no pull request to open.'
    : `Pull request ${result.status}: ${result.url}`;
}

/** Run the tool, and return its exit code. */
export async function runCli(
  argv: string[],
  deps: CliDeps = {},
): Promise<number> {
  const env = deps.env ?? process.env;
  const stdout = deps.stdout ?? (text => process.stdout.write(`${text}\n`));
  const stderr = deps.stderr ?? (text => process.stderr.write(`${text}\n`));
  const createClient =
    deps.createClient ??
    ((token: string): GithubClient => {
      const octokit = new Octokit({ auth: token });
      return { request: (route, params) => octokit.request(route, params) };
    });

  try {
    const args = parseArguments(argv);
    if (!args) {
      stdout(USAGE);
      return EXIT_NO_CHANGES;
    }
    const config = await readConfig(args.config);

    // Before the scan, which can take minutes.
    let target: Target;
    if (args.dir !== undefined) {
      const found = await stat(args.dir).catch(() => undefined);
      if (!found?.isDirectory()) {
        throw new Error(`There is no folder ${args.dir}.`);
      }
      target = { kind: 'directory', dir: args.dir };
    } else {
      if (!env.GITHUB_TOKEN) {
        throw new Error(
          `Set GITHUB_TOKEN to a token for ${config.repo.owner}/${config.repo.name}, or use a local checkout.`,
        );
      }
      target = { kind: 'github', client: createClient(env.GITHUB_TOKEN) };
    }
    const providers = loadProviders(
      config.sources.map(source => source.vendor),
      deps.loadPackage,
    );

    const { plan, published } = await runImport({
      config,
      providers,
      target,
      apply: args.apply,
      allowMassDelete: args.allowMassDelete,
      // Not on stdout, which can be JSON.
      logger: { info: stderr, warn: stderr },
      onPlan: result =>
        stdout(
          args.json
            ? JSON.stringify(result, null, 2)
            : formatPlan(result).trimEnd(),
        ),
    });
    if (published) stdout(`\n${describePublished(published)}`);
    return isEmptyPlan(plan) ? EXIT_NO_CHANGES : EXIT_CHANGES;
  } catch (e) {
    const { message } = e as Error;
    stderr(e instanceof UsageError ? `${message}\n\n${USAGE}` : message);
    if (e instanceof MassDeletionError) {
      stderr('To allow it, add --allow-mass-delete.');
    }
    return EXIT_ERROR;
  }
}
