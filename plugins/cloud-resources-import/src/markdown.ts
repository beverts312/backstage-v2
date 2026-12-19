import { formatPlan, summarizePlan } from './format';
import { ImportPlan } from './plan';

/** GitHub refuses PR bodies longer than this. */
const MAX_BODY = 65_000;

const count = (plan: ImportPlan, action: string) =>
  plan.changes.filter(c => c.action === action).length;

const code = (value: string) => `\`${value.replace(/`/g, "'")}\``;

/** Most items listed in one section; the full plan has the rest. */
const MAX_LIST = 200;

const list = (items: string[]) =>
  [
    ...items.slice(0, MAX_LIST).map(item => `- ${item}`),
    ...(items.length > MAX_LIST
      ? [`- … and ${items.length - MAX_LIST} more (see the full plan)`]
      : []),
  ].join('\n');

/**
 * A one-line summary of a plan, for PR titles and commit messages, e.g.
 * `Cloud resources import: prod-clouds (+3 ~1 -1)`.
 *
 * @public
 */
export function planTitle(plan: ImportPlan): string {
  return `Cloud resources import: ${plan.configName} (+${count(
    plan,
    'create',
  )} ~${count(plan, 'update')} -${count(plan, 'delete')})`;
}

/**
 * The plan as Markdown for a pull request: totals, a table by vendor and
 * type, the deletions, type changes and failed scopes, and the full plan in
 * a collapsed block. Kept under GitHub's size limit.
 *
 * @public
 */
export function formatPlanMarkdown(plan: ImportPlan): string {
  const parts: string[] = [
    `Cloud resources import for ${code(plan.configName)}: **${count(
      plan,
      'create',
    )}** to create, **${count(plan, 'update')}** to update, **${count(
      plan,
      'delete',
    )}** to delete.`,
  ];

  const rows = summarizePlan(plan);
  if (rows.length) {
    parts.push(
      [
        '| Vendor | Type | Create | Update | Delete |',
        '| --- | --- | ---: | ---: | ---: |',
        ...rows.map(
          r =>
            `| ${r.vendor} | ${r.type} | ${r.create} | ${r.update} | ${r.delete} |`,
        ),
      ].join('\n'),
    );
  }

  const deletes = plan.changes.filter(c => c.action === 'delete');
  if (deletes.length) {
    parts.push(
      `### Deletions\n\nThese resources weren't found, so their files are deleted. To keep a file, mark it with the annotation \`cloud-resources.beverts312.io/import: ignore\`.\n\n${list(
        deletes.map(c => `${code(c.path)} (${c.vendor} ${c.type})`),
      )}`,
    );
  }

  const typeChanges = plan.changes.flatMap(c =>
    c.action === 'update' && c.previousType ? [c] : [],
  );
  if (typeChanges.length) {
    parts.push(
      `### Type changes\n\nThese files keep their path and name; only \`spec.type\` and the importer's fields change.\n\n${list(
        typeChanges.map(c => `${code(c.path)}: ${c.previousType} → ${c.type}`),
      )}`,
    );
  }

  if (plan.failedScopes.length) {
    parts.push(
      `### Failed scopes\n\nNothing of these vendors is deleted in this run.\n\n${list(
        plan.failedScopes.map(f => `${f.vendor} ${code(f.scope)}: ${f.error}`),
      )}`,
    );
  }

  const footer =
    '_Opened by the cloud resources importer. Add owners, systems and other metadata to the files on the base branch: later imports only change the fields that come from the cloud._';
  const open = '<details>\n<summary>Full plan</summary>\n\n```text\n';
  const close = '```\n\n</details>';
  const head = parts.join('\n\n');
  const room =
    MAX_BODY - head.length - open.length - close.length - footer.length - 16;
  let full = formatPlan(plan).replace(/```/g, "'''");
  if (full.length > room) {
    full = `${full.slice(
      0,
      Math.max(0, room - 80),
    )}\n… (cut: the full plan is too long for a pull request)\n`;
  }
  return `${head}\n\n${open}${full}${close}\n\n${footer}\n`;
}
