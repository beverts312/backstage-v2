#!/usr/bin/env node
// Creates this repo's new packages on npm, so the Release workflow can publish
// them. npm only allows a trusted publisher on a package that already exists.
//
//   yarn init:npm             shows what would be created
//   yarn init:npm --publish   creates the packages and trusts release.yml
//
// Each new package gets an empty placeholder version, not the plugin's code.
// The first real release replaces it as `latest`. Safe to run again: it picks
// up where it stopped.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const REGISTRY = 'https://registry.npmjs.org/';
const REPOSITORY = 'beverts312/backstage-v2';
const WORKFLOW = 'release.yml';
// Below every real version, including 0.0.0.
const PLACEHOLDER_VERSION = '0.0.0-placeholder.0';
// npm adds 0.0.0-stage to new packages by itself.
const NOT_RELEASES = [PLACEHOLDER_VERSION, '0.0.0-stage'];
// npm now wants a trusted publisher's permissions, which npm 11.13 can't send.
// This runs a newer npm for that step, whichever one is installed.
const NEW_NPM = ['exec', '--yes', '--package=npm@12', '--', 'npm'];
const LOOKUPS_AT_ONCE = 10;
// npm recommends this between trust calls, to stay under its rate limit.
const PAUSE_MS = 2000;

const USAGE = `Usage: yarn init:npm [--publish] [--only <text>]

  (no flag)      show what would be created, without changing anything
  --publish      create the packages and add their trusted publisher
  --only <text>  only packages with <text> in their name, such as "hue"`;

class UserError extends Error {}

async function publicPackages() {
  const dirs = await readdir(join(ROOT, 'plugins'), { withFileTypes: true });
  const manifests = await Promise.all(
    dirs
      .filter(dir => dir.isDirectory())
      .map(async dir => {
        const file = join(ROOT, 'plugins', dir.name, 'package.json');
        try {
          return JSON.parse(await readFile(file, 'utf8'));
        } catch (error) {
          if (error.code === 'ENOENT') return undefined;
          throw error;
        }
      }),
  );
  return manifests
    .filter(manifest => manifest && !manifest.private)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** `missing`, `placeholder` (no real release yet) or `released`. */
async function npmState(name) {
  const response = await fetch(REGISTRY + name.replace('/', '%2f'), {
    headers: { accept: 'application/vnd.npm.install-v1+json' },
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 404) return 'missing';
  if (!response.ok) {
    throw new UserError(`npm answered ${response.status} for ${name}`);
  }
  const { versions } = await response.json();
  return Object.keys(versions).every(v => NOT_RELEASES.includes(v))
    ? 'placeholder'
    : 'released';
}

async function npmStates(manifests) {
  const states = new Map();
  const queue = [...manifests];
  await Promise.all(
    Array.from({ length: LOOKUPS_AT_ONCE }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        states.set(next.name, await npmState(next.name));
      }
    }),
  );
  return states;
}

/**
 * Runs npm in this terminal. npm only offers the passkey login when stdin and
 * stdout are a terminal, so just stderr is captured, and still shown.
 */
function npm(args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn('npm', [...args, `--registry=${REGISTRY}`], {
      cwd,
      stdio: ['inherit', 'inherit', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', chunk => {
      stderr += chunk;
      process.stderr.write(chunk);
    });
    child.on('error', reject);
    child.on('close', code => resolve({ ok: code === 0, stderr }));
  });
}

async function logIn(cwd) {
  const whoami = () =>
    spawnSync('npm', ['whoami', `--registry=${REGISTRY}`], {
      cwd,
      encoding: 'utf8',
    });
  let result = whoami();
  if (result.status !== 0) {
    console.log('You are not logged in to npm. Starting the login.');
    await npm(['login', '--auth-type=web'], cwd);
    result = whoami();
    if (result.status !== 0) throw new UserError('Could not log in to npm.');
  }
  console.log(`Logged in to npm as ${result.stdout.trim()}.`);
}

async function publishPlaceholder(manifest, cwd) {
  await writeFile(
    join(cwd, 'package.json'),
    JSON.stringify(
      {
        name: manifest.name,
        version: PLACEHOLDER_VERSION,
        description: 'Placeholder. The first release is on its way.',
        license: manifest.license,
        repository: manifest.repository,
      },
      null,
      2,
    ),
  );
  await writeFile(
    join(cwd, 'README.md'),
    `# ${manifest.name}\n\nThis version is an empty placeholder. The plugin's code is at\nhttps://github.com/${REPOSITORY}.\n`,
  );
  const { ok, stderr } = await npm(
    // npm wants a tag for a prerelease, and gives a first version `latest`.
    [
      'publish',
      '--access=public',
      '--tag=latest',
      '--auth-type=web',
      '--loglevel=error',
    ],
    cwd,
  );
  // A lookup can miss a package that was only just created.
  if (ok || /previously published version/i.test(stderr)) return;
  throw new UserError(failure(`publish ${manifest.name}`, stderr));
}

/** Whether a package has a trusted publisher. Only reads, so no passkey. */
function isTrusted(name, cwd) {
  const { status, stdout, stderr } = spawnSync(
    'npm',
    [...NEW_NPM, 'trust', 'list', name, '--json', `--registry=${REGISTRY}`],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  // If npm won't say, try to add it: npm refuses a second one.
  return status === 0 && !stderr.includes('E4') && stdout.includes(WORKFLOW);
}

async function trustWorkflow(name, cwd) {
  if (isTrusted(name, cwd)) {
    console.log('Already trusted.');
    return;
  }
  for (let attempt = 1; ; attempt++) {
    const { ok, stderr } = await npm(
      [
        ...NEW_NPM,
        'trust',
        'github',
        name,
        `--file=${WORKFLOW}`,
        `--repository=${REPOSITORY}`,
        '--allow-publish',
        '--yes',
        '--auth-type=web',
        '--loglevel=error',
      ],
      cwd,
    );
    if (ok) return;
    if (/\bE409\b/.test(stderr)) {
      console.log(`${name} already has a trusted publisher.`);
      return;
    }
    // A new package can take a moment to show up everywhere.
    if (!/\bE404\b/.test(stderr) || attempt === 4) {
      throw new UserError(
        failure(`add the trusted publisher of ${name}`, stderr),
      );
    }
    console.log('npm does not see the package yet. Trying again soon.');
    await sleep(attempt * 5000);
  }
}

function failure(action, stderr) {
  const hint = /\bE429\b/.test(stderr)
    ? 'npm is limiting your requests. Wait a while, then run this again.'
    : 'Fix the npm error above, then run this again.';
  return `Could not ${action}. ${hint} Finished packages are skipped or left as they are.`;
}

async function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        publish: { type: 'boolean' },
        only: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    throw new UserError(`${error.message}\n\n${USAGE}`);
  }
  if (values.help) {
    console.log(USAGE);
    return;
  }

  const manifests = (await publicPackages()).filter(
    ({ name }) => !values.only || name.includes(values.only),
  );
  const states = await npmStates(manifests);
  const inState = state => manifests.filter(m => states.get(m.name) === state);
  const missing = inState('missing');
  // From an earlier run. They may still need their trusted publisher.
  const placeholders = inState('placeholder');

  console.log(
    `${manifests.length} packages: ${inState('released').length} released, ` +
      `${placeholders.length} placeholders, ${missing.length} not on npm.`,
  );
  for (const { name } of missing) console.log(`  create ${name}`);
  for (const { name } of placeholders) {
    console.log(`  check the trusted publisher of ${name}`);
  }
  if (missing.length + placeholders.length === 0) {
    console.log('Nothing to do.');
    return;
  }
  if (!values.publish) {
    console.log('\nNothing was changed. Add --publish to do this.');
    return;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new UserError('Run this in a terminal: npm asks for your passkey.');
  }

  // Outside the repo, so npm ignores its workspaces.
  const cwd = await mkdtemp(join(tmpdir(), 'init-npm-'));
  try {
    await logIn(cwd);
    console.log(
      '\nWhen npm opens the browser for your passkey, choose to skip two-factor' +
        '\nauthentication for the next 5 minutes. If that runs out, npm asks again.',
    );
    // Existing packages first, so a limit on new ones can't hold them up.
    for (const [i, { name }] of placeholders.entries()) {
      console.log(
        `\n[${i + 1}/${placeholders.length}] Trusting ${WORKFLOW} for ${name}`,
      );
      await trustWorkflow(name, cwd);
      await sleep(PAUSE_MS);
    }
    for (const [i, manifest] of missing.entries()) {
      console.log(`\n[${i + 1}/${missing.length}] Creating ${manifest.name}`);
      await publishPlaceholder(manifest, cwd);
      await sleep(PAUSE_MS);
      await trustWorkflow(manifest.name, cwd);
      await sleep(PAUSE_MS);
    }
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
  console.log('\nDone. The Release workflow can now publish these packages.');
}

main().catch(error => {
  console.error(error instanceof UserError ? error.message : error);
  process.exitCode = 1;
});
