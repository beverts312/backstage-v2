import {
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
} from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import { MediaFile } from '@beverts312/backstage-plugin-media-common';
import {
  entityToYaml,
  updateEntityInYaml,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import { ANNOTATION_MEDIA_SCAN } from '@beverts312/backstage-plugin-media-node';
import { IngestConfig } from './config';
import { Fields, isFields, resolveFiles, toEntity } from './entities';
import { AssetGroup } from './grouping';

type Scan = Pick<
  IngestConfig,
  'id' | 'store' | 'path' | 'defaults' | 'writeTo'
>;

/** The key of a group, from the folder that is scanned. */
export const relativeKey = (group: AssetGroup, { path }: Pick<Scan, 'path'>) =>
  path ? group.key.slice(path.length + 1) : group.key;

export const scanOf = (group: AssetGroup, scan: Pick<Scan, 'id' | 'path'>) =>
  `${scan.id}/${relativeKey(group, scan)}`;

/** As it is written: beside the files, paths start there. */
function toWritten(file: MediaFile, group: AssetGroup, scan: Scan): Fields {
  if (scan.writeTo?.type !== 'sidecar') {
    return { ...file };
  }
  const { store, path, ...rest } = file;
  const { role, label, ...others } = rest;
  return {
    role,
    ...(label && { label }),
    path: group.folder ? path.slice(group.folder.length + 1) : path,
    ...others,
  };
}

/** What to write for an asset that has no YAML in the place for it. */
export function newContent(
  group: AssetGroup,
  sidecar: Fields | undefined,
  scan: Scan,
): Fields {
  const { apiVersion, kind, metadata, spec } = toEntity(group, sidecar, scan);
  const { name, title, annotations, ...others } = metadata;
  const {
    [ANNOTATION_LOCATION]: _location,
    [ANNOTATION_ORIGIN_LOCATION]: _origin,
    ...kept
  } = annotations!;
  const { files, ...fields } = spec as Fields;
  return {
    apiVersion,
    kind,
    metadata: {
      name,
      title,
      ...others,
      annotations: { ...kept, [ANNOTATION_MEDIA_SCAN]: scanOf(group, scan) },
    },
    spec: {
      ...fields,
      files: (files as MediaFile[]).map(file => toWritten(file, group, scan)),
    },
  };
}

/**
 * Brings the files of YAML that a scan wrote up to date, and leaves everything else as
 * it is. That is: files that are gone go, new ones are added, sizes are set, and other
 * details are filled in if they are missing. Gives undefined if there would be no file
 * left.
 *
 * @param sizes - By path, of every file that the scan found, also other groups'.
 */
export function updateContent(
  content: Fields,
  group: AssetGroup,
  scan: Scan,
  sizes: Map<string, number>,
): Fields | undefined {
  const spec = (content.spec ?? {}) as Fields;
  const written = spec.files ?? [];
  if (!Array.isArray(written) || !written.every(isFields)) {
    throw new InputError('spec.files must be a list of files');
  }
  const resolved = (
    scan.writeTo?.type === 'git'
      ? written
      : resolveFiles(written, group, scan.store)
  ) as Fields[];
  const inScan = (path: string) =>
    !scan.path || path.startsWith(`${scan.path}/`);
  const files = written.flatMap((file: Fields, index: number) => {
    const { store, path } = resolved[index];
    if (store !== scan.store || typeof path !== 'string' || !inScan(path)) {
      return [file];
    }
    const size = sizes.get(path);
    if (size === undefined) {
      return [];
    }
    const found = group.files.find(f => f.path === path);
    const details = (['width', 'height', 'codec'] as const).filter(
      key => found?.[key] !== undefined && file[key] === undefined,
    );
    return [
      {
        ...file,
        size,
        ...Object.fromEntries(details.map(key => [key, found![key]])),
      },
    ];
  });
  const known = new Set(
    resolved.filter(f => f.store === scan.store).map(({ path }) => path),
  );
  files.push(
    ...group.files
      .filter(({ path }) => !known.has(path))
      .map(file => toWritten(file, group, scan)),
  );
  if (!files.length) {
    return undefined;
  }
  const metadata = content.metadata as Fields;
  return {
    ...content,
    metadata: {
      ...metadata,
      annotations: {
        ...(metadata.annotations as Fields),
        [ANNOTATION_MEDIA_SCAN]: scanOf(group, scan),
      },
    },
    spec: {
      ...spec,
      ...(group.duration &&
        spec.duration === undefined && { duration: group.duration }),
      files,
    },
  };
}

/** The text of new YAML, or of `text` with only what is different changed. */
export function toText(content: Fields, text?: string): string {
  if (text === undefined) {
    return entityToYaml(content);
  }
  const { name, namespace = 'default' } = content.metadata as Fields;
  if (typeof name !== 'string') {
    throw new InputError('It needs a metadata.name to be changed');
  }
  return updateEntityInYaml(
    text,
    { kind: String(content.kind), namespace: String(namespace), name },
    content,
  );
}
