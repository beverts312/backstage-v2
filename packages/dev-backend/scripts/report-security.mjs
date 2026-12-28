#!/usr/bin/env node
// Scans the entities of examples/security-scans.yaml again, and reports the
// results to a running backend. Nothing is really scanned.
//
//   yarn security:report                 every scanner finds the same as before
//   yarn security:report deps            only one of: cloud, repo, deps
//   yarn security:report repo --fixed    finds nothing wrong, so findings are resolved
//   yarn security:report cloud --failed  every scan fails, so nothing changes
//
// It reports to the dev backend. For another one, set SECURITY_URL to its URL and
// SECURITY_TOKEN to an access token.
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { parse } from 'yaml';

const SOURCES = {
  cloud: 'cloud-scanner',
  repo: 'repo-scanner',
  deps: 'dependency-scanner',
};
const USAGE = `Usage: yarn security:report [${Object.keys(SOURCES).join(
  ' | ',
)}]... [--fixed | --failed]`;

const url = process.env.SECURITY_URL || 'http://localhost:7007';

function readArgs() {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { fixed: { type: 'boolean' }, failed: { type: 'boolean' } },
    });
    if (
      (values.fixed && values.failed) ||
      positionals.some(kind => !Object.hasOwn(SOURCES, kind))
    ) {
      return undefined;
    }
    return { ...values, kinds: positionals };
  } catch {
    return undefined;
  }
}

/** The last scan of each target by each scanner. */
function lastScans(scans, kinds) {
  const sources = kinds.map(kind => SOURCES[kind]);
  const last = new Map();
  for (const scan of scans) {
    const key = JSON.stringify([scan.source, scan.scope, scan.target]);
    const isLater = !(last.get(key)?.daysAgo <= scan.daysAgo);
    if (isLater && (!sources.length || sources.includes(scan.source))) {
      last.set(key, scan);
    }
  }
  return [...last.values()];
}

function toReport(scan, { fixed, failed }) {
  const { target, scope, commit, policies = [], vulnerabilities = [] } = scan;
  const report = { target, scope, commit, completedAt: new Date() };
  const error = failed ? 'The scanner has no access' : !fixed && scan.error;
  if (error) {
    return { ...report, status: 'failed', error };
  }
  return {
    ...report,
    status: 'succeeded',
    policies: fixed
      ? policies.map(({ id }) => ({ id, result: 'pass' }))
      : policies,
    vulnerabilities: fixed ? [] : vulnerabilities,
  };
}

async function send(scan, report) {
  const token =
    process.env.SECURITY_TOKEN ||
    // The dev backend's mock sign-in takes the name of the scanner from this.
    `mock-service-token:${JSON.stringify({ sub: scan.source })}`;
  const response = await fetch(new URL('/api/security/reports', url), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(report),
  });
  const text = await response.text();
  if (response.ok) {
    return JSON.parse(text);
  }
  let message = text;
  try {
    message = JSON.parse(text).error.message;
  } catch {
    // Not from Backstage.
  }
  throw new Error(`${response.status} ${message}`);
}

const args = readArgs();
if (!args) {
  console.error(USAGE);
  process.exit(2);
}
const file = new URL('../examples/security-scans.yaml', import.meta.url);
for (const scan of lastScans(parse(await readFile(file, 'utf8')), args.kinds)) {
  const name = `${scan.source} (${scan.scope})`;
  try {
    const report = toReport(scan, args);
    const { entityRef, findings, notRecorded } = await send(scan, report);
    const counts = Object.entries(findings)
      .filter(([, count]) => count)
      .map(([what, count]) => `${count} ${what}`);
    const skipped = notRecorded.map(({ id, reason }) => `${id}: ${reason}`);
    const result =
      report.status === 'failed' ? ['scan failed'] : [...counts, ...skipped];
    console.log(`${name} ${entityRef}: ${result.join(', ') || 'no findings'}`);
  } catch (error) {
    const reason = error.cause?.code ?? error.message;
    const [target] = Object.values(scan.target);
    console.error(`${name} ${target}: not reported: ${reason}`);
    process.exitCode = 1;
  }
}
