#!/usr/bin/env node
// Runs a cloud resource import from this machine, with your own logins.
//
//   yarn import:cloud google --setup   once: turns on what Google needs
//   yarn import:cloud google           shows what would change
//   yarn import:cloud google --pr      opens or updates the pull request
//
// The name is a config in temporal/config/imports. AWS uses AWS_PROFILE, Google
// uses your gcloud login, Cloudflare uses CLOUDFLARE_API_TOKEN, and GitHub uses GITHUB_TOKEN or
// your gh login.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ASSET_API = 'cloudasset.googleapis.com';
const ASSET_ROLE = 'roles/cloudasset.viewer';
// Google counts API calls against a project. It needs the Cloud Asset API.
const QUOTA_PROJECT = process.env.GOOGLE_QUOTA_PROJECT || 'main-411208';

// In the management account, so it can reach every other one.
const AWS_PROFILE = 'AdministratorAccess2-500664327072';

const USAGE = `Usage: yarn import:cloud <config> [--pr | --setup]

  <config>   a file in temporal/config/imports, such as aws or google
  (no flag)  show what would change, without changing anything
  --pr       open or update the import's pull request
  --setup    google only: turn on the API and role it needs, asking first`;

class UserError extends Error {}

function run(command, args) {
  try {
    return execFileSync(command, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (e) {
    if (e.code === 'ENOENT') throw new UserError(`${command} isn't installed.`);
    throw new UserError(
      `${command} ${args.join(' ')} failed:\n${String(e.stderr).trim()}`,
    );
  }
}

function gcloud(...args) {
  try {
    return run('gcloud', args);
  } catch (e) {
    if (/gcloud auth login|Reauthentication/.test(e.message)) {
      throw new UserError('Sign in to Google first: gcloud auth login');
    }
    throw e;
  }
}

/** Picks the AWS login, and checks that it still works. */
function useAwsLogin() {
  if (process.env.AWS_ACCESS_KEY_ID) return;
  process.env.AWS_PROFILE ||= AWS_PROFILE;
  try {
    run('aws', ['sts', 'get-caller-identity']);
  } catch (e) {
    throw new UserError(
      `${e.message}\n\nSign in to AWS first: aws sso login --profile ${process.env.AWS_PROFILE}`,
    );
  }
}

/** Signs Google requests with the gcloud login. */
function gcloudAuth() {
  let token;
  let fetchedAt = 0;
  return {
    async getRequestHeaders() {
      if (Date.now() - fetchedAt > 10 * 60_000) {
        token = gcloud('auth', 'print-access-token');
        fetchedAt = Date.now();
      }
      return {
        authorization: `Bearer ${token}`,
        'x-goog-user-project': QUOTA_PROJECT,
      };
    },
  };
}

async function setupGoogle() {
  const account = gcloud('config', 'get-value', 'account');
  const organizations = gcloud('organizations', 'list', '--format=json');
  const steps = [];

  const enabled = gcloud(
    'services',
    'list',
    '--enabled',
    `--project=${QUOTA_PROJECT}`,
    `--filter=config.name=${ASSET_API}`,
    '--format=value(config.name)',
  );
  if (!enabled) {
    steps.push({
      why: `Turn on the Cloud Asset API in ${QUOTA_PROJECT}`,
      args: ['services', 'enable', ASSET_API, `--project=${QUOTA_PROJECT}`],
    });
  }
  for (const { name, displayName } of JSON.parse(organizations)) {
    const id = name.split('/').pop();
    const policy = JSON.parse(
      gcloud('organizations', 'get-iam-policy', id, '--format=json'),
    );
    const member = `user:${account}`;
    const granted = policy.bindings?.some(
      b => b.role === ASSET_ROLE && !b.condition && b.members.includes(member),
    );
    if (!granted) {
      steps.push({
        why: `Let ${account} read (not change) every resource in ${displayName}`,
        args: [
          'organizations',
          'add-iam-policy-binding',
          id,
          `--member=${member}`,
          `--role=${ASSET_ROLE}`,
          '--condition=None',
          '--format=none',
        ],
      });
    }
  }

  if (!steps.length) {
    console.log('Google is already set up.');
    return;
  }
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    for (const { why, args } of steps) {
      console.log(`\n${why}:\n  gcloud ${args.join(' ')}`);
      const answer = await prompt.question('Run it? [y/N] ');
      if (!/^y(es)?$/i.test(answer.trim())) {
        console.log('Skipped.');
        continue;
      }
      gcloud(...args);
      console.log('Done.');
    }
  } finally {
    prompt.close();
  }
  console.log(
    '\nNew access can take a few minutes. Then run: yarn import:cloud google',
  );
}

/** The plugins are TypeScript, so bundle them the way the worker does. */
async function loadImporter() {
  const outfile = join(ROOT, 'node_modules/.cache/import-cloud-resources.cjs');
  await mkdir(join(ROOT, 'node_modules/.cache'), { recursive: true });
  const plugin = '@beverts312/backstage-plugin-cloud-resources-import';
  await build({
    stdin: {
      contents: `
        export * from '${plugin}';
        export { createAwsProvider } from '${plugin}-aws';
        export { createCloudflareProvider } from '${plugin}-cloudflare';
        export { createGoogleProvider } from '${plugin}-google';
        export { Octokit } from '@octokit/core';
        export { parse } from 'yaml';`,
      resolveDir: join(ROOT, 'temporal/worker'),
    },
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    logLevel: 'warning',
  });
  return createRequire(import.meta.url)(outfile);
}

async function importResources(name, openPullRequest) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new UserError(USAGE);
  const file = join(ROOT, `temporal/config/imports/${name}.yaml`);
  const text = await readFile(file, 'utf8').catch(() => {
    throw new UserError(`There is no config ${file}`);
  });
  const importer = await loadImporter();
  const config = importer.parseImportConfig(importer.parse(text));
  if (config.sources.some(s => s.vendor === 'aws')) useAwsLogin();
  const logger = { info: console.error, warn: console.error };

  console.error(`Scanning ${config.sources.map(s => s.vendor).join(', ')}...`);
  const discovery = await importer.discoverResources({
    config,
    logger,
    providers: [
      importer.createAwsProvider(),
      importer.createCloudflareProvider(),
      importer.createGoogleProvider({ auth: gcloudAuth() }),
    ],
  });
  // An empty plan would close an open pull request.
  if (!discovery.resources.length) {
    const failed = discovery.sources.some(s => s.failures.length);
    throw new UserError(
      failed && name === 'google'
        ? 'Nothing could be scanned. If this is the first run: yarn import:cloud google --setup'
        : 'Found no resources, so nothing was changed. Check what the credentials can see.',
    );
  }

  const octokit = new importer.Octokit({
    auth: process.env.GITHUB_TOKEN || run('gh', ['auth', 'token']),
  });
  const client = { request: (route, params) => octokit.request(route, params) };
  const { files, sha } = await importer.readGithubRepoFiles({
    client,
    repo: config.repo,
  });
  const plan = importer.planImport({ config, discovery, files });
  console.log(importer.formatPlan(plan));

  if (!openPullRequest) {
    if (plan.changes.length) {
      console.log(`\nTo open a pull request: yarn import:cloud ${name} --pr`);
    }
    return;
  }
  const result = await importer.publishPlan({
    client,
    config,
    plan,
    baseSha: sha,
    logger,
  });
  console.log('\nPull request:', result);
}

async function main() {
  let args;
  try {
    args = parseArgs({
      allowPositionals: true,
      options: {
        pr: { type: 'boolean' },
        setup: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (e) {
    throw new UserError(`${e.message}\n\n${USAGE}`);
  }
  const { values, positionals } = args;
  if (values.help) {
    console.log(USAGE);
    return;
  }
  const [name, ...rest] = positionals;
  if (!name || rest.length || (values.pr && values.setup)) {
    throw new UserError(USAGE);
  }
  if (values.setup) {
    if (name !== 'google') throw new UserError(`${name} needs no setup.`);
    await setupGoogle();
    return;
  }
  await importResources(name, values.pr);
}

main().catch(e => {
  console.error(e instanceof UserError ? e.message : e);
  process.exitCode = 1;
});
