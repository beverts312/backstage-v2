import { Config } from '@backstage/config';
import { InputError, NotAllowedError } from '@backstage/errors';
import {
  PageLabel,
  labelSchema,
  principalRefSchema,
} from '@beverts312/backstage-plugin-pages-common';

/** A protected label from `pages.labels`. */
export interface ProtectedLabel {
  name: string;
  /** The user or group that may set the label, as a lowercase entity ref. */
  ownerRef: string;
  description?: string;
}

/** Reads the protected labels from `pages.labels`, checking each. */
export function readProtectedLabels(config: Config): ProtectedLabel[] {
  const labels = (config.getOptionalConfigArray('pages.labels') ?? []).map(
    (entry, index) => {
      const at = `pages.labels[${index}]`;
      const name = labelSchema.safeParse(entry.getString('name'));
      if (!name.success) {
        throw new InputError(
          `Invalid ${at}.name: ${name.error.issues[0].message}`,
        );
      }
      const owner = principalRefSchema.safeParse(entry.getString('ownerRef'));
      if (!owner.success) {
        throw new InputError(
          `Invalid ${at}.ownerRef: ${owner.error.issues[0].message}`,
        );
      }
      return {
        name: name.data,
        ownerRef: owner.data.toLowerCase(),
        description: entry.getOptionalString('description'),
      };
    },
  );
  const names = labels.map(label => label.name);
  const duplicate = names.find((name, i) => names.indexOf(name) !== i);
  if (duplicate) {
    throw new InputError(`pages.labels declares '${duplicate}' twice`);
  }
  return labels;
}

/** Decides who may set which labels. */
export class Labels {
  private readonly protectedByName: Map<string, ProtectedLabel>;

  constructor(protectedLabels: ProtectedLabel[]) {
    this.protectedByName = new Map(protectedLabels.map(l => [l.name, l]));
  }

  /** Whether any of the labels is protected. */
  anyProtected(names: string[]): boolean {
    return names.some(name => this.protectedByName.has(name));
  }

  /**
   * Throws unless the claims may make the change from `before` to `after`:
   * adding or removing a protected label takes its owner.
   */
  assertCanChange(before: string[], after: string[], claims: string[]) {
    const changed = [
      ...after.filter(name => !before.includes(name)),
      ...before.filter(name => !after.includes(name)),
    ];
    for (const name of changed) {
      const label = this.protectedByName.get(name);
      if (label && !claims.includes(label.ownerRef)) {
        throw new NotAllowedError(
          `Only ${label.ownerRef} may add or remove the label '${name}'`,
        );
      }
    }
  }

  /** The protected labels, and the standard ones in use, for pickers. */
  list(inUse: string[], claims: string[]): PageLabel[] {
    const protectedLabels = [...this.protectedByName.values()].map(
      (label): PageLabel => ({
        name: label.name,
        protected: true,
        ownerRef: label.ownerRef,
        ...(label.description ? { description: label.description } : {}),
        canSet: claims.includes(label.ownerRef),
      }),
    );
    const standard = inUse
      .filter(name => !this.protectedByName.has(name))
      .map((name): PageLabel => ({ name, protected: false, canSet: true }));
    return [...protectedLabels, ...standard].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }
}
