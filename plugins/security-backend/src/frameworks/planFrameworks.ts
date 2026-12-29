import {
  BundleFramework,
  compareControlIds,
  FrameworkContent,
  normalizePolicyId,
  PolicyImportError,
  PolicyImportItem,
} from '@beverts312/backstage-plugin-security-common';
import { actionDecider, ImportDecisions } from '../policies/planImport';

/** A framework of a bundle, with its place in it, starting at 1. */
export interface ParsedFramework {
  position: number;
  framework: BundleFramework;
}

/** A framework as it is, and what the last import gave it. */
export interface ExistingFramework {
  id: string;
  revision: number;
  updatedBy: string;
  updatedAt: string;
  content: FrameworkContent;
  imported?: FrameworkContent;
}

/** What an import does to one framework. */
export interface PlannedFramework {
  id: string;
  existing?: ExistingFramework;
  item: PolicyImportItem;
  /** What it is after the import, if that saves it. */
  content: FrameworkContent;
}

/**
 * Content with everything in a fixed order, to store and to compare. Policies
 * have to be IDs, and not aliases.
 */
export function frameworkContentOf(
  content: FrameworkContent,
): FrameworkContent {
  return {
    name: content.name,
    ...(content.version && { version: content.version }),
    description: content.description,
    controls: content.controls
      .map(({ id, name, description, policies }) => ({
        id,
        name,
        description,
        policies: [...policies].sort(),
      }))
      .sort((a, b) => compareControlIds(a.id, b.id)),
  };
}

/**
 * Replaces the policies of the controls with their IDs, without duplicates.
 * `onUnknown` is told about those that no policy has.
 */
export function resolvePolicies(
  content: FrameworkContent,
  idOf: (name: string) => string | undefined,
  onUnknown: (name: string, controlId: string) => void,
): FrameworkContent {
  return frameworkContentOf({
    ...content,
    controls: content.controls.map(control => ({
      ...control,
      policies: [
        ...new Set(
          control.policies.flatMap(name => {
            const id = idOf(name);
            if (id === undefined) {
              onUnknown(name, control.id);
            }
            return id ?? [];
          }),
        ),
      ],
    })),
  });
}

/**
 * What is different: names of fields, and each control by itself. So an edit of
 * one control isn't in the way of an import that changes another.
 */
function differences(a: FrameworkContent, b: FrameworkContent): string[] {
  const partsOf = ({ controls, ...fields }: FrameworkContent) =>
    new Map([
      ...['name', 'version', 'description'].map(
        field =>
          [
            field,
            { label: field, value: fields[field as keyof typeof fields] },
          ] as const,
      ),
      ...controls.map(
        control =>
          [
            `control ${normalizePolicyId(control.id)}`,
            { label: `control ${control.id}`, value: JSON.stringify(control) },
          ] as const,
      ),
    ]);
  const [left, right] = [partsOf(a), partsOf(b)];
  return [...new Map([...right, ...left])]
    .filter(([key]) => left.get(key)?.value !== right.get(key)?.value)
    .map(([, { label }]) => label);
}

/** Works out what a bundle does to its frameworks, as `planImport` does. */
export function planFrameworks(options: {
  frameworks: ParsedFramework[];
  /** By normalized ID. */
  existing: Map<string, ExistingFramework>;
  /** The policy with an ID or alias, after the policies are imported. */
  policyIdOf: (name: string) => string | undefined;
  decisions: ImportDecisions;
}): { planned: PlannedFramework[]; errors: PolicyImportError[] } {
  const { existing, policyIdOf } = options;
  const decide = actionDecider(options.decisions);
  const errors: PolicyImportError[] = [];
  const planned = options.frameworks.map(
    ({ position, framework }): PlannedFramework => {
      const { id, ...given } = framework;
      const content = resolvePolicies(given, policyIdOf, (name, controlId) =>
        errors.push({
          position,
          id,
          isFramework: true,
          field: `control ${controlId}`,
          message: `There is no policy '${name}'`,
        }),
      );
      const found = existing.get(normalizePolicyId(id));
      if (!found) {
        const item = {
          id,
          name: content.name,
          action: 'create' as const,
          changes: [],
        };
        return { id, content, item };
      }
      const changes = differences(content, found.content);
      const edited = found.imported
        ? differences(found.content, found.imported)
        : changes;
      return {
        id: found.id,
        existing: found,
        content,
        item: {
          id: found.id,
          name: content.name,
          ...decide({ current: found, changes, edited }),
        },
      };
    },
  );
  return { planned, errors };
}
