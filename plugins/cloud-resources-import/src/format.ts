import { ImportPlan } from './plan';

/**
 * Counts of a plan's changes for one vendor and type.
 *
 * @public
 */
export interface PlanSummaryRow {
  vendor: string;
  type: string;
  create: number;
  update: number;
  delete: number;
}

/**
 * Count a plan's changes by vendor and type, sorted.
 *
 * @public
 */
export function summarizePlan(plan: ImportPlan): PlanSummaryRow[] {
  const rows = new Map<string, PlanSummaryRow>();
  for (const change of plan.changes) {
    const id = `${change.vendor}\u0000${change.type}`;
    const row = rows.get(id) ?? {
      vendor: change.vendor,
      type: change.type,
      create: 0,
      update: 0,
      delete: 0,
    };
    row[change.action] += 1;
    rows.set(id, row);
  }
  return [...rows.values()].sort((a, b) =>
    a.vendor === b.vendor
      ? Number(a.type > b.type) - Number(a.type < b.type)
      : Number(a.vendor > b.vendor) - Number(a.vendor < b.vendor),
  );
}

/**
 * Whether the plan changes no file.
 *
 * @public
 */
export function isEmptyPlan(plan: ImportPlan): boolean {
  return plan.changes.length === 0;
}

function show(value: unknown): string {
  return value === undefined ? '(none)' : JSON.stringify(value);
}

/**
 * The plan as text for a terminal or a log: totals, then each change with
 * its field changes, then failed scopes, kept files and warnings.
 *
 * @public
 */
export function formatPlan(plan: ImportPlan): string {
  const count = (action: string) =>
    plan.changes.filter(c => c.action === action).length;
  const lines = [
    `Cloud resources import plan for ${plan.configName}: ${count(
      'create',
    )} to create, ${count('update')} to update, ${count('delete')} to delete.`,
  ];

  if (plan.changes.length) {
    lines.push('');
    for (const change of plan.changes) {
      const what = `${change.vendor} ${change.type} ${change.key.slice(
        change.vendor.length + 1,
      )}`;
      if (change.action === 'create') {
        lines.push(`+ ${change.path} (${what})`);
      } else if (change.action === 'delete') {
        lines.push(`- ${change.path} (${what})`);
      } else {
        lines.push(`~ ${change.path} (${what})`);
        for (const field of change.fields) {
          lines.push(
            `    ${field.field}: ${show(field.before)} -> ${show(field.after)}`,
          );
        }
      }
      if (change.action !== 'delete') {
        for (const ref of change.unresolved) {
          lines.push(
            `    ! ${ref.field}: ${ref.ref.externalId} isn't in this run or the repo, so it is left out`,
          );
        }
      }
    }
  }

  const section = (title: string, items: string[]) => {
    if (items.length) {
      lines.push('', `${title}:`, ...items.map(item => `  ${item}`));
    }
  };
  section(
    'Failed scopes (nothing of these vendors is deleted)',
    plan.failedScopes.map(f => `${f.vendor} ${f.scope}: ${f.error}`),
  );
  section(
    'Files kept although their resource was not found',
    plan.keptFiles.map(k => `${k.path}: ${k.reason}`),
  );
  section(
    'Resources left alone',
    plan.skipped.map(s => `${s.path ?? s.key}: ${s.reason}`),
  );
  section('Warnings', plan.warnings);
  return `${lines.join('\n')}\n`;
}
