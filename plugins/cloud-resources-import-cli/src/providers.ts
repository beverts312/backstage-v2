import { createRequire } from 'node:module';
import { join } from 'node:path';
import { CloudProvider } from '@beverts312/backstage-plugin-cloud-resources-import';

const PREFIX = '@beverts312/backstage-plugin-cloud-resources-import-';

/** Loads a package, or returns undefined when it isn't installed. */
export type LoadPackage = (name: string) => unknown;

/** Looks next to this package first, then in the current folder's project. */
export const loadInstalled: LoadPackage = name => {
  for (const from of [__filename, join(process.cwd(), 'index.js')]) {
    const requireFrom = createRequire(from);
    let path: string;
    try {
      path = requireFrom.resolve(name);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'MODULE_NOT_FOUND') continue;
      throw e;
    }
    // Outside the try, so a broken provider isn't reported as missing.
    return requireFrom(path);
  }
  return undefined;
};

/**
 * The provider of each vendor. A vendor's package is named after it, and has a
 * function to create its provider, such as `createAwsProvider`.
 */
export function loadProviders(
  vendors: string[],
  load: LoadPackage = loadInstalled,
): CloudProvider[] {
  const names = [...new Set(vendors.map(vendor => vendor.toLowerCase()))];
  return names.map(vendor => {
    if (!/^[a-z0-9]+$/.test(vendor)) {
      throw new Error(`"${vendor}" isn't the name of a vendor.`);
    }
    const name = `${PREFIX}${vendor}`;
    const module = load(name) as Record<string, unknown> | undefined;
    if (!module) {
      throw new Error(
        `The config has a source for ${vendor}, which needs the package ${name}. Install it next to this one:\n  npm install ${name}`,
      );
    }
    const factory = `create${vendor[0].toUpperCase()}${vendor.slice(
      1,
    )}Provider`;
    const create = module[factory];
    if (typeof create !== 'function') {
      throw new Error(`${name} has no ${factory}. Update it and run again.`);
    }
    return create();
  });
}
