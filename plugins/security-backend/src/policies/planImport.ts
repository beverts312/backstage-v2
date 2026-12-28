import {
  normalizePolicyId,
  Policy,
  PolicyContent,
  PolicyImportAction,
  PolicyImportError,
  PolicyImportItem,
  PolicyOverwrite,
  PolicySnapshot,
  PolicyState,
} from '@beverts312/backstage-plugin-security-common';
import { ParsedPolicy } from './parseBundle';

/** What to do about policies that were edited since the last import. */
export interface ImportDecisions {
  overwrite?: PolicyOverwrite[];
  keep?: string[];
}

/** A policy as it is, and what the last import gave it. */
export interface ExistingPolicy {
  policy: Policy;
  imported?: PolicySnapshot;
}

/** What an import does to one policy. */
export interface PlannedPolicy {
  /** The ID it has already, which can be in another case than in the bundle. */
  id: string;
  existing?: ExistingPolicy;
  item: PolicyImportItem;
  /** What it is after the import, if that saves it. */
  content: PolicyContent;
  state: PolicyState;
  /** What the next import compares it with. */
  imported: PolicySnapshot;
}

/** Content with its fields in a fixed order, to store and to compare. */
export function contentOf(content: PolicyContent): PolicyContent {
  return {
    name: content.name,
    category: content.category,
    severity: content.severity,
    description: content.description,
    remediation: content.remediation,
    targets: content.targets.map(({ kind, type, vendor }) => ({
      kind,
      ...(type && { type }),
      ...(vendor && { vendor }),
    })),
    aliases: [...content.aliases],
  };
}

/** The fields that are different, with the state as one of them. */
function differences(a: PolicySnapshot, b: PolicySnapshot): string[] {
  const fieldsOf = ({ content, state }: PolicySnapshot) =>
    Object.entries({ ...contentOf(content), state });
  const other = new Map(fieldsOf(b));
  return fieldsOf(a)
    .filter(
      ([field, value]) =>
        JSON.stringify(value) !== JSON.stringify(other.get(field)),
    )
    .map(([field]) => field);
}

/**
 * Works out what a bundle does to each of its policies.
 *
 * A policy is a conflict if the bundle would undo an edit: a field that isn't
 * what the last import made it, and that the bundle changes. Without an earlier
 * import, every change is one.
 */
export function planImport(options: {
  policies: ParsedPolicy[];
  /** By normalized ID. */
  existing: Map<string, ExistingPolicy>;
  /** Every ID and alias in use: the normalized name, and its policy. */
  names: Map<string, { policyId: string; isId: boolean }>;
  decisions: ImportDecisions;
}): { planned: PlannedPolicy[]; errors: PolicyImportError[] } {
  const { existing, decisions } = options;
  const keep = new Set(decisions.keep?.map(normalizePolicyId));
  const overwrite = new Map(
    decisions.overwrite?.map(({ id, revision }) => [
      normalizePolicyId(id),
      revision,
    ]),
  );

  const planned = options.policies.map(({ policy }): PlannedPolicy => {
    const key = normalizePolicyId(policy.id);
    const content = contentOf(policy);
    // A new policy may be put in use right away. `draft` says nothing about
    // one that exists, as nothing can become a draft again.
    const wanted = policy.state === 'draft' ? undefined : policy.state;
    const found = existing.get(key);
    if (!found) {
      const snapshot: PolicySnapshot = {
        content,
        state: wanted ?? 'draft',
      };
      return {
        id: policy.id,
        ...snapshot,
        imported: snapshot,
        item: {
          id: policy.id,
          name: policy.name,
          action: 'create',
          changes: [],
        },
      };
    }

    const current: PolicySnapshot = {
      content: contentOf(found.policy),
      state: found.policy.state,
    };
    const next = { content, state: wanted ?? current.state };
    const changes = differences(next, current);
    const edited = found.imported
      ? differences(current, found.imported)
      : changes;
    const fields = changes.filter(field => edited.includes(field));

    let action: PolicyImportAction;
    if (current.state === 'retired') {
      action = 'retired';
    } else if (changes.length === 0) {
      action = 'unchanged';
    } else if (keep.has(key)) {
      action = 'kept';
    } else if (
      fields.length > 0 &&
      overwrite.get(key) !== found.policy.revision
    ) {
      action = 'conflict';
    } else {
      action = 'update';
    }
    return {
      id: found.policy.id,
      existing: found,
      ...next,
      imported: {
        content,
        // An edit of the state stays one while the bundles don't have any.
        state: wanted ?? found.imported?.state ?? current.state,
      },
      item: {
        id: found.policy.id,
        name: policy.name,
        action,
        changes,
        ...(action === 'conflict' && {
          conflict: {
            fields,
            revision: found.policy.revision,
            updatedBy: found.policy.updatedBy,
            updatedAt: found.policy.updatedAt,
          },
        }),
      },
    };
  });

  return { planned, errors: nameErrors(options, planned) };
}

/** Finds IDs and aliases that two policies would have after the import. */
function nameErrors(
  options: Parameters<typeof planImport>[0],
  planned: PlannedPolicy[],
): PolicyImportError[] {
  // Conflicts too: they may be overwritten in the next try.
  const replaced = planned.map(
    ({ item }) => item.action !== 'kept' && item.action !== 'retired',
  );
  const freed = new Set(
    planned.filter((_, index) => replaced[index]).map(({ id }) => id),
  );
  const names = new Map(
    [...options.names].filter(([, { policyId }]) => !freed.has(policyId)),
  );

  const errors: PolicyImportError[] = [];
  // IDs first, so that the error is about the alias.
  for (const isId of [true, false]) {
    planned.forEach(({ id, content }, index) => {
      if (!replaced[index]) {
        return;
      }
      for (const name of isId ? [id] : content.aliases) {
        const key = normalizePolicyId(name);
        const taken = names.get(key);
        if (taken) {
          const what = taken.isId ? 'the ID' : 'an alias';
          errors.push({
            position: options.policies[index].position,
            id,
            field: isId ? 'id' : 'aliases',
            message:
              taken.policyId === id
                ? "Can't have its own ID as an alias"
                : `'${name}' is already ${what} of policy '${taken.policyId}'`,
          });
        } else {
          names.set(key, { policyId: id, isId });
        }
      }
    });
  }
  return errors.sort((a, b) => a.position! - b.position!);
}
