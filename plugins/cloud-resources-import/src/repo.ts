import { Document, isMap, parseAllDocuments } from 'yaml';
import { IMPORT_ANNOTATIONS, MANAGED_BY_IMPORTER } from './entity';
import { resourceKey } from './naming';

/**
 * A file in the entity repo. Paths are relative to the repo root and use `/`.
 *
 * @public
 */
export interface RepoFile {
  path: string;
  content: string;
}

/**
 * An entity found in the repo.
 *
 * @public
 */
export interface ExistingEntity {
  path: string;
  name: string;
  kind: string;
  /** Set for cloud resources with a vendor and an external id. */
  key?: string;
  vendor?: string;
  type?: string;
  /** Created by the importer for this config. Only these are updated or deleted. */
  managed: boolean;
  /** `import: ignore`: never updated or deleted. */
  ignored: boolean;
  /** Managed fields that a person has taken over. */
  unmanagedFields: Set<string>;
  /** Whether the entity is the only document in its file. */
  alone: boolean;
  doc: Document;
}

/**
 * The entities in the repo.
 *
 * @public
 */
export interface RepoIndex {
  entities: ExistingEntity[];
  byKey: Map<string, ExistingEntity>;
  paths: Set<string>;
  /** Keys found in more than one file. The first one wins. */
  duplicates: { key: string; paths: string[] }[];
}

/**
 * A file under the import path isn't valid YAML. The importer stops rather
 * than create duplicates of resources it can't see.
 *
 * @public
 */
export class RepoParseError extends Error {
  constructor(readonly files: { path: string; message: string }[]) {
    super(
      `Could not parse ${
        files.length
      } file(s) in the entity repo. Fix them and run again:\n${files
        .map(f => `  - ${f.path}: ${f.message}`)
        .join('\n')}`,
    );
    this.name = 'RepoParseError';
  }
}

const str = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

/**
 * Parse the YAML files and index their entities by resource key (vendor and
 * external id). Files that aren't `.yaml` or `.yml` are ignored.
 *
 * @param files - the files under the import path
 * @param configName - the config's `name`; files another config imported are
 *   left alone
 * @public
 */
export function indexRepo(files: RepoFile[], configName: string): RepoIndex {
  const entities: ExistingEntity[] = [];
  const byKey = new Map<string, ExistingEntity>();
  const paths = new Set<string>();
  const failures: { path: string; message: string }[] = [];
  const seen = new Map<string, string[]>();

  for (const file of [...files].sort((a, b) =>
    a.path < b.path ? -1 : Number(a.path > b.path),
  )) {
    paths.add(file.path);
    if (!/\.ya?ml$/i.test(file.path)) {
      continue;
    }
    const docs = parseAllDocuments(file.content);
    if (!Array.isArray(docs)) {
      continue; // an empty stream
    }
    const broken = docs.flatMap(doc => doc.errors);
    if (broken.length) {
      failures.push({ path: file.path, message: broken[0].message });
      continue;
    }
    const real = docs.filter(doc => doc.contents !== null);
    for (const doc of real) {
      if (!isMap(doc.contents)) {
        continue;
      }
      const raw = doc.toJS() as Record<string, any>;
      const name = str(raw?.metadata?.name);
      const kind = str(raw?.kind);
      if (!name || !kind) {
        continue;
      }
      const annotations = (raw.metadata?.annotations ?? {}) as Record<
        string,
        unknown
      >;
      const vendor = str(raw.spec?.vendor);
      const externalId =
        raw.spec?.externalId === undefined
          ? undefined
          : str(String(raw.spec.externalId));
      const key =
        kind.toLowerCase() === 'resource' && vendor && externalId
          ? resourceKey(vendor, externalId)
          : undefined;
      const entity: ExistingEntity = {
        path: file.path,
        name,
        kind,
        key,
        vendor: vendor?.toLowerCase(),
        type: str(raw.spec?.type),
        managed:
          annotations[IMPORT_ANNOTATIONS.managedBy] === MANAGED_BY_IMPORTER &&
          annotations[IMPORT_ANNOTATIONS.source] === configName,
        ignored: annotations[IMPORT_ANNOTATIONS.import] === 'ignore',
        unmanagedFields: new Set(
          (str(annotations[IMPORT_ANNOTATIONS.unmanagedFields]) ?? '')
            .split(',')
            .map(field => field.trim())
            .filter(Boolean),
        ),
        alone: real.length === 1,
        doc,
      };
      entities.push(entity);
      if (key) {
        seen.set(key, [...(seen.get(key) ?? []), file.path]);
        if (!byKey.has(key)) {
          byKey.set(key, entity);
        }
      }
    }
  }

  if (failures.length) {
    throw new RepoParseError(failures);
  }
  const duplicates = [...seen.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([key, list]) => ({ key, paths: list }));
  return { entities, byKey, paths, duplicates };
}
