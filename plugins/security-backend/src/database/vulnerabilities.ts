import { Knex } from 'knex';
import {
  FindingColumns,
  findingIdentity,
  VulnerabilityInput,
} from '../reports/findings';
import { batches } from './batches';

const VULNERABILITIES = 'security_vulnerabilities';
const ALIASES = 'security_vulnerability_aliases';
const FINDINGS = 'security_findings';
const EXEMPTIONS = 'security_exemptions';

/** Any number that nothing else in the plugin's database uses. */
const LOCK_KEY = 280_286;

const isCve = (id: string) => id.startsWith('CVE-');
const isGhsa = (id: string) => id.startsWith('GHSA-');

/** CVE IDs are written in upper case, and GHSA IDs in lower case. */
export function normalizeVulnerabilityId(id: string): string {
  if (/^cve-/i.test(id)) {
    return id.toUpperCase();
  }
  return /^ghsa-/i.test(id) ? `GHSA-${id.slice(5).toLowerCase()}` : id;
}

/** The ID that a vulnerability is stored under, given any that it has. */
export async function findStoredId(knex: Knex, id: string): Promise<string> {
  const alias = normalizeVulnerabilityId(id.trim());
  const row = await knex(ALIASES).where({ alias }).first();
  return row?.vulnerability_id ?? alias;
}

/** Keeps vulnerabilities from being made one until the transaction ends. */
export async function lockVulnerabilities(tx: Knex.Transaction) {
  if (tx.client.config.client === 'pg') {
    await tx.raw('SELECT pg_advisory_xact_lock(?)', [LOCK_KEY]);
  }
}

/**
 * Puts the vulnerabilities of a report in the database, and returns the ID that
 * each reported ID has there.
 *
 * A vulnerability can have a CVE ID, a GHSA ID and others, and is stored once,
 * under its CVE ID if that is known. If a report shows that two stored ones are
 * the same, they are made one. Two with different CVE IDs are never the same,
 * whatever a scanner says.
 */
export async function saveVulnerabilities(
  tx: Knex.Transaction,
  reported: VulnerabilityInput[],
): Promise<Map<string, string>> {
  if (reported.length === 0) {
    return new Map();
  }
  // Reports take turns from here until they are saved. Otherwise one could add
  // a vulnerability while another makes the same one part of a third.
  await lockVulnerabilities(tx);
  const items = reported
    .map(item => ({
      item,
      id: normalizeVulnerabilityId(item.id),
      aliases: item.aliases.map(normalizeVulnerabilityId),
    }))
    .sort((a, b) => (a.id < b.id ? -1 : Number(a.id > b.id)));

  const names = [...new Set(items.flatMap(i => [i.id, ...i.aliases]))];
  const stored = new Map<string, string>();
  for (const batch of batches(names)) {
    const rows = await tx(ALIASES)
      .whereIn('alias', batch)
      .select('alias', 'vulnerability_id');
    rows.forEach(row => stored.set(row.alias, row.vulnerability_id));
  }

  /** IDs that turn out to be others, followed to the end. */
  const links = new Map(stored);
  const rootOf = (id: string): string => {
    const next = links.get(id);
    return next === undefined ? id : rootOf(next);
  };
  for (const { id, aliases } of items) {
    const all = [...new Set([id, ...aliases])];
    const cves = all.filter(isCve);
    // With several CVE IDs it can't be told which one the others belong to.
    if (cves.length > 1) {
      continue;
    }
    const target = rootOf(cves[0] ?? all.find(isGhsa) ?? id);
    for (const name of all) {
      const root = rootOf(name);
      if (root !== target && !isCve(root)) {
        links.set(root, target);
      }
    }
  }

  const roots = new Map(items.map(({ id }) => [id, rootOf(id)]));
  const targets = new Set(roots.values());
  for (const name of links.keys()) {
    targets.add(rootOf(name));
  }
  for (const batch of batches([...targets].sort())) {
    await tx(VULNERABILITIES)
      .insert(batch.map(id => ({ id, links: '[]' })))
      .onConflict('id')
      .ignore();
  }

  for (const name of [...links.keys()].sort()) {
    const root = rootOf(name);
    if (stored.get(name) !== root) {
      await mergeInto(tx, name, root);
    }
  }

  await saveDetails(
    tx,
    items.map(({ item, id }) => ({ ...item, id: roots.get(id)! })),
  );
  return new Map(items.map(({ item, id }) => [item.id, roots.get(id)!]));
}

/** Makes one ID an alias of another, with what is recorded for it. */
async function mergeInto(tx: Knex.Transaction, from: string, to: string) {
  const row = await tx(VULNERABILITIES).where({ id: from }).first();
  if (row) {
    await tx(ALIASES)
      .where({ vulnerability_id: from })
      .update({ vulnerability_id: to });
    await moveFindings(tx, from, to);
    await tx(EXEMPTIONS)
      .where({ vulnerability_id: from })
      .update({ vulnerability_id: to });
    await tx(VULNERABILITIES).where({ id: from }).delete();
  }
  await tx(ALIASES)
    .insert({ alias: from, vulnerability_id: to })
    .onConflict('alias')
    .merge();
}

async function moveFindings(tx: Knex.Transaction, from: string, to: string) {
  type Row = FindingColumns & {
    id: string;
    entity_ref: string;
    source: string;
    scope: string;
    state: string;
    first_seen_at: Date | string | number;
  };
  const findings: Row[] = await tx(FINDINGS).where({ vulnerability_id: from });
  for (const finding of findings) {
    const { entity_ref, source, scope } = finding;
    const identity = findingIdentity({ ...finding, vulnerability_id: to });
    const same: Row | undefined = await tx(FINDINGS)
      .where({ entity_ref, source, scope, identity })
      .first();
    if (same) {
      // Keep the one that is open, and how long it has been known.
      const [keep, drop] =
        same.state === 'open' || finding.state !== 'open'
          ? [same, finding]
          : [finding, same];
      await tx(FINDINGS).where({ id: drop.id }).delete();
      const firstSeen = Math.min(
        new Date(same.first_seen_at).getTime(),
        new Date(finding.first_seen_at).getTime(),
      );
      await tx(FINDINGS)
        .where({ id: keep.id })
        .update({
          identity,
          vulnerability_id: to,
          first_seen_at: new Date(firstSeen),
        });
    } else {
      await tx(FINDINGS)
        .where({ id: finding.id })
        .update({ identity, vulnerability_id: to });
    }
  }
}

/** Saves the summaries and links that are new. */
async function saveDetails(tx: Knex.Transaction, items: VulnerabilityInput[]) {
  const details = new Map<string, { summary?: string; links: string[] }>();
  for (const { id, summary, links } of items) {
    const current = details.get(id);
    details.set(id, {
      summary: current?.summary || summary,
      links: current?.links.length ? current.links : links,
    });
  }
  for (const batch of batches([...details.keys()].sort())) {
    const rows: Array<{ id: string; summary: string | null; links: string }> =
      await tx(VULNERABILITIES).whereIn('id', batch).orderBy('id');
    for (const row of rows) {
      const { summary, links } = details.get(row.id)!;
      const next = {
        summary: summary || row.summary,
        links: links.length ? JSON.stringify(links) : row.links,
      };
      if (next.summary !== row.summary || next.links !== row.links) {
        await tx(VULNERABILITIES).where({ id: row.id }).update(next);
      }
    }
  }
}
