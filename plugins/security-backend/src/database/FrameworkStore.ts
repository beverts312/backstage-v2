import { isDatabaseConflictError } from '@backstage/backend-plugin-api';
import { ConflictError, InputError, NotFoundError } from '@backstage/errors';
import {
  compareControlIds,
  ControlPolicy,
  Framework,
  FrameworkContent,
  FrameworkSummary,
  normalizePolicyId,
  PolicyControl,
} from '@beverts312/backstage-plugin-security-common';
import { Knex } from 'knex';
import {
  ExistingFramework,
  frameworkContentOf,
  PlannedFramework,
  resolvePolicies,
} from '../frameworks/planFrameworks';
import { batches } from './batches';

const FRAMEWORKS = 'security_frameworks';
const CONTROLS = 'security_framework_controls';
const CONTROL_POLICIES = 'security_control_policies';

/** Rows to insert at once, within every database's limits. */
const INSERT_SIZE = 200;

/** How many policies that don't exist to name. */
const MAX_UNKNOWN = 10;

interface FrameworkRow {
  id: string;
  normalized_id: string;
  name: string;
  version: string | null;
  description: string;
  revision: number;
  created_by: string;
  created_at: Date | string | number;
  updated_by: string;
  updated_at: Date | string | number;
  imported: string | null;
}

/** The controls of a framework with the policies that count now. */
export interface FrameworkMapping {
  frameworkId: string;
  controls: Array<{ controlId: string; policyIds: string[] }>;
}

const toIso = (value: Date | string | number) => new Date(value).toISOString();

const metadataOf = (row: FrameworkRow) => ({
  id: row.id,
  name: row.name,
  ...(row.version && { version: row.version }),
  revision: row.revision,
  createdBy: row.created_by,
  createdAt: toIso(row.created_at),
  updatedBy: row.updated_by,
  updatedAt: toIso(row.updated_at),
});

const columnsOf = ({ name, version, description }: FrameworkContent) => ({
  name,
  version: version ?? null,
  description,
});

const staleError = (id: string) =>
  new ConflictError(
    `Framework '${id}' was changed by someone else. Reload it and try again`,
  );

/** The part that people edit, with the IDs of policies. */
const contentOf = (framework: Framework): FrameworkContent =>
  frameworkContentOf({
    ...framework,
    controls: framework.controls.map(control => ({
      ...control,
      policies: control.policies.map(({ id }) => id),
    })),
  });

/**
 * The frameworks, their controls, and which policies support those. Unlike
 * policies they can be deleted, as nothing else refers to them.
 */
export class FrameworkStore {
  constructor(private readonly knex: Knex) {}

  async listFrameworks(): Promise<FrameworkSummary[]> {
    const [rows, mappings] = await Promise.all([
      this.knex<FrameworkRow>(FRAMEWORKS).select('*'),
      this.listMappings(),
    ]);
    const byId = new Map(mappings.map(m => [m.frameworkId, m.controls]));
    return rows
      .map(row => {
        const controls = byId.get(row.id) ?? [];
        return {
          ...metadataOf(row),
          controlCount: controls.length,
          coveredCount: controls.filter(c => c.policyIds.length > 0).length,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
  }

  async getFramework(id: string): Promise<Framework> {
    return this.load(this.knex, await this.findRow(this.knex, id));
  }

  /** The controls of one framework or of all, with their enabled policies. */
  async listMappings(id?: string): Promise<FrameworkMapping[]> {
    const where = id === undefined ? {} : { framework_id: id };
    const [controls, policies] = await Promise.all([
      this.knex(CONTROLS)
        .where(where)
        .select('framework_id', 'normalized_id', 'id'),
      this.knex(`${CONTROL_POLICIES} as c`)
        .join('security_policies as p', 'p.id', 'c.policy_id')
        .where(where)
        .where('p.state', 'enabled')
        .select('c.framework_id', 'c.control_id', 'c.policy_id'),
    ]);
    const mappings = new Map<string, FrameworkMapping>();
    const byKey = new Map<string, string[]>();
    controls.sort((a, b) => compareControlIds(a.id, b.id));
    for (const row of controls) {
      const { framework_id: frameworkId, normalized_id: key } = row;
      const policyIds: string[] = [];
      const mapping: FrameworkMapping = mappings.get(frameworkId) ?? {
        frameworkId,
        controls: [],
      };
      mapping.controls.push({ controlId: row.id, policyIds });
      mappings.set(frameworkId, mapping);
      byKey.set(JSON.stringify([frameworkId, key]), policyIds);
    }
    for (const { framework_id, control_id, policy_id } of policies) {
      byKey.get(JSON.stringify([framework_id, control_id]))?.push(policy_id);
    }
    return [...mappings.values()];
  }

  /** The controls that a policy supports. */
  async listControlsOf(policyId: string): Promise<PolicyControl[]> {
    const rows = await this.knex(`${CONTROL_POLICIES} as cp`)
      .join('security_policies as p', 'p.id', 'cp.policy_id')
      .join(`${FRAMEWORKS} as f`, 'f.id', 'cp.framework_id')
      .join(`${CONTROLS} as c`, on =>
        on
          .on('c.framework_id', 'cp.framework_id')
          .andOn('c.normalized_id', 'cp.control_id'),
      )
      .where('p.normalized_id', normalizePolicyId(policyId))
      .select(
        'f.id as framework_id',
        'f.name as framework_name',
        'f.version',
        'c.id',
        'c.name',
      );
    return rows
      .map(row => ({
        frameworkId: row.framework_id,
        frameworkName: row.framework_name,
        ...(row.version && { frameworkVersion: row.version }),
        controlId: row.id,
        controlName: row.name,
      }))
      .sort(
        (a, b) =>
          a.frameworkName.localeCompare(b.frameworkName) ||
          a.frameworkId.localeCompare(b.frameworkId) ||
          compareControlIds(a.controlId, b.controlId),
      );
  }

  async createFramework(
    id: string,
    options: { content: FrameworkContent; authorRef: string },
  ): Promise<Framework> {
    const key = normalizePolicyId(id);
    const taken = () =>
      new ConflictError(`There already is a framework with the ID '${id}'`);
    try {
      return await this.knex.transaction(async tx => {
        if (await tx(FRAMEWORKS).where({ normalized_id: key }).first()) {
          throw taken();
        }
        const content = await withPolicyIds(tx, options.content);
        await insertFramework(tx, id, content, options.authorRef);
        return this.load(tx, await this.findRow(tx, id));
      });
    } catch (error) {
      throw isDatabaseConflictError(error) ? taken() : error;
    }
  }

  /**
   * Replaces the content of a framework. If nothing is different, it stays at
   * its revision.
   */
  async updateFramework(
    id: string,
    options: {
      content: FrameworkContent;
      authorRef: string;
      baseRevision: number;
    },
  ): Promise<Framework> {
    return this.knex.transaction(async tx => {
      const row = await this.findRow(tx, id);
      if (row.revision !== options.baseRevision) {
        throw staleError(row.id);
      }
      const content = await withPolicyIds(tx, options.content);
      const current = await this.load(tx, row);
      if (JSON.stringify(contentOf(current)) === JSON.stringify(content)) {
        return current;
      }
      await replaceFramework(tx, row, content, options.authorRef);
      return this.load(tx, await this.findRow(tx, id));
    });
  }

  async deleteFramework(id: string, baseRevision: number): Promise<void> {
    await this.knex.transaction(async tx => {
      const row = await this.findRow(tx, id);
      const deleted = await tx(FRAMEWORKS)
        .where({ id: row.id, revision: baseRevision })
        .delete();
      if (deleted === 0) {
        throw staleError(row.id);
      }
    });
  }

  /** Those with these IDs, by normalized ID, for an import. */
  async findExisting(
    tx: Knex.Transaction,
    ids: string[],
  ): Promise<Map<string, ExistingFramework>> {
    const rows: FrameworkRow[] = await tx(FRAMEWORKS).whereIn(
      'normalized_id',
      ids.map(normalizePolicyId),
    );
    const found = new Map<string, ExistingFramework>();
    for (const row of rows) {
      const { id, revision, updatedBy, updatedAt } = metadataOf(row);
      found.set(row.normalized_id, {
        id,
        revision,
        updatedBy,
        updatedAt,
        content: contentOf(await this.load(tx, row)),
        ...(row.imported && { imported: JSON.parse(row.imported) }),
      });
    }
    return found;
  }

  /** Saves what `planFrameworks` planned. */
  async applyImport(
    tx: Knex.Transaction,
    planned: PlannedFramework[],
    authorRef: string,
  ) {
    for (const { id, content, existing, item } of planned) {
      const imported = JSON.stringify(content);
      if (item.action === 'create') {
        await insertFramework(tx, id, content, authorRef, imported);
      } else if (item.action === 'update') {
        await replaceFramework(tx, existing!, content, authorRef, imported);
      } else if (item.action === 'unchanged') {
        await tx(FRAMEWORKS).where({ id }).update({ imported });
      }
    }
  }

  private async findRow(knex: Knex, id: string): Promise<FrameworkRow> {
    const row = await knex<FrameworkRow>(FRAMEWORKS)
      .where({ normalized_id: normalizePolicyId(id) })
      .first();
    if (!row) {
      throw new NotFoundError(`There is no framework '${id}'`);
    }
    return row;
  }

  private async load(knex: Knex, row: FrameworkRow): Promise<Framework> {
    const controls = await knex(CONTROLS).where({ framework_id: row.id });
    const policies = await knex(`${CONTROL_POLICIES} as c`)
      .join('security_policies as p', 'p.id', 'c.policy_id')
      .where('c.framework_id', row.id)
      .orderBy('p.normalized_id')
      .select('c.control_id', 'p.id', 'p.name', 'p.severity', 'p.state');
    const byControl = new Map<string, ControlPolicy[]>(
      controls.map(control => [control.normalized_id, []]),
    );
    for (const { control_id, ...policy } of policies) {
      byControl.get(control_id)?.push(policy);
    }
    return {
      ...metadataOf(row),
      description: row.description,
      controls: controls
        .map(control => ({
          id: control.id,
          name: control.name,
          description: control.description,
          policies: byControl.get(control.normalized_id)!,
        }))
        .sort((a, b) => compareControlIds(a.id, b.id)),
    };
  }
}

/** Finds the policies that the controls name, by ID or alias. */
async function withPolicyIds(
  tx: Knex.Transaction,
  content: FrameworkContent,
): Promise<FrameworkContent> {
  const names = new Set(
    content.controls.flatMap(c => c.policies).map(normalizePolicyId),
  );
  const ids = new Map<string, string>();
  for (const batch of batches([...names])) {
    const rows = await tx('security_policy_names')
      .whereIn('normalized_name', batch)
      .select('normalized_name', 'policy_id');
    rows.forEach(row => ids.set(row.normalized_name, row.policy_id));
  }
  const unknown = new Set<string>();
  const result = resolvePolicies(
    content,
    name => ids.get(normalizePolicyId(name)),
    name => unknown.add(name),
  );
  if (unknown.size > 0) {
    const named = [...unknown].slice(0, MAX_UNKNOWN);
    const more = unknown.size - named.length;
    throw new InputError(
      `There is no policy ${named.map(name => `'${name}'`).join(', ')}${
        more > 0 ? ` and ${more} more` : ''
      }`,
    );
  }
  return result;
}

async function insertFramework(
  tx: Knex.Transaction,
  id: string,
  content: FrameworkContent,
  authorRef: string,
  imported: string | null = null,
) {
  const now = new Date();
  await tx(FRAMEWORKS).insert({
    id,
    normalized_id: normalizePolicyId(id),
    ...columnsOf(content),
    revision: 1,
    created_by: authorRef,
    created_at: now,
    updated_by: authorRef,
    updated_at: now,
    imported,
  });
  await insertControls(tx, id, content);
}

/** Saves the next revision, unless someone else was first. */
async function replaceFramework(
  tx: Knex.Transaction,
  { id, revision }: { id: string; revision: number },
  content: FrameworkContent,
  authorRef: string,
  imported?: string,
) {
  const updated = await tx(FRAMEWORKS)
    .where({ id, revision })
    .update({
      ...columnsOf(content),
      revision: revision + 1,
      updated_by: authorRef,
      updated_at: new Date(),
      ...(imported !== undefined && { imported }),
    });
  if (updated === 0) {
    throw staleError(id);
  }
  await tx(CONTROLS).where({ framework_id: id }).delete();
  await insertControls(tx, id, content);
}

async function insertControls(
  tx: Knex.Transaction,
  frameworkId: string,
  { controls }: FrameworkContent,
) {
  const rows = controls.map(({ id, name, description }) => ({
    framework_id: frameworkId,
    normalized_id: normalizePolicyId(id),
    id,
    name,
    description,
  }));
  for (const batch of batches(rows, INSERT_SIZE)) {
    await tx(CONTROLS).insert(batch);
  }
  const policies = controls.flatMap(control =>
    control.policies.map(policyId => ({
      framework_id: frameworkId,
      control_id: normalizePolicyId(control.id),
      policy_id: policyId,
    })),
  );
  for (const batch of batches(policies, INSERT_SIZE)) {
    await tx(CONTROL_POLICIES).insert(batch);
  }
}
