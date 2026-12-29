import {
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
  Entity,
  KubernetesValidatorFunctions,
  entityEnvelopeSchemaValidator,
} from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import {
  MEDIA_ASSET_API_VERSION,
  MEDIA_ASSET_KIND,
  getMediaAssetSpec,
} from '@beverts312/backstage-plugin-media-common';
import { ANNOTATION_MEDIA_SCAN } from '@beverts312/backstage-plugin-media-node';
import { createHash } from 'crypto';
import { parseAllDocuments } from 'yaml';
import { IngestConfig } from './config';
import { AssetGroup } from './grouping';

const validateEnvelope = entityEnvelopeSchemaValidator<Entity>();
const MAX_NAME = 63;

export type Fields = Record<string, unknown>;

export const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The scan that wrote this YAML, if one did. */
export function getScan(content: Fields | undefined): string | undefined {
  const { annotations } = (content?.metadata ?? {}) as Fields;
  const scan = isFields(annotations)
    ? annotations[ANNOTATION_MEDIA_SCAN]
    : undefined;
  return typeof scan === 'string' ? scan : undefined;
}

/** A name that an entity can have, such as `beach-at-dawn` for `Beach at dawn!`. */
export function toEntityName(title: string): string {
  const name = title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_NAME)
    .replace(/^-+|-+$/g, '');
  // Nothing is left of a title in another script.
  return (
    name ||
    `asset-${createHash('sha256').update(title).digest('hex').slice(0, 10)}`
  );
}

/** Reads an asset's own YAML. It may leave out what the files and defaults say. */
export function parseSidecar(data: Buffer): Fields {
  const documents = parseAllDocuments(data.toString('utf8'));
  if (documents.length !== 1) {
    throw new InputError('It must have exactly one entity');
  }
  if (documents[0].errors.length) {
    // The first line. The others quote the file.
    throw new InputError(documents[0].errors[0].message.split('\n')[0]);
  }
  const entity = documents[0].toJS({ maxAliasCount: 100 });
  if (
    !isFields(entity) ||
    entity.kind !== MEDIA_ASSET_KIND ||
    entity.apiVersion !== MEDIA_ASSET_API_VERSION
  ) {
    throw new InputError(
      `It must have kind: ${MEDIA_ASSET_KIND} and apiVersion: ${MEDIA_ASSET_API_VERSION}`,
    );
  }
  for (const key of ['metadata', 'spec']) {
    if (entity[key] !== undefined && !isFields(entity[key])) {
      throw new InputError(`Its ${key} must have fields`);
    }
  }
  return entity;
}

/**
 * Makes the paths of a sidecar's files relative to the store. They have to be in the
 * sidecar's folder, as whoever can write there could otherwise name, and so see, the
 * files of any other asset.
 */
export function resolveFiles(files: unknown, group: AssetGroup, store: string) {
  if (!Array.isArray(files)) {
    return files;
  }
  const inFolder = group.folder ? `${group.folder}/` : '';
  return files.map((file, index) => {
    if (!isFields(file) || typeof file.path !== 'string') {
      return file; // For the schema to report.
    }
    if (file.store === undefined) {
      return { ...file, store, path: `${inFolder}${file.path}` };
    }
    if (file.store !== store || !file.path.startsWith(inFolder)) {
      throw new InputError(
        `spec.files.${index}: A file has to be in the same folder as this YAML, or below it`,
      );
    }
    return file;
  });
}

/**
 * The entity of an asset: what its own YAML says, then what its files say, and then
 * the defaults. Throws if that isn't valid.
 */
export function toEntity(
  group: AssetGroup,
  sidecar: Fields | undefined,
  config: Pick<IngestConfig, 'id' | 'store' | 'defaults'>,
  /** `anyFile` is only for YAML from a place that may name any file, such as a repo. */
  options?: {
    anyFile?: boolean;
    /** Where its YAML is, or will be once it is written. */
    yamlPath?: string;
  },
): Entity {
  const metadata = (sidecar?.metadata ?? {}) as Fields;
  const spec = (sidecar?.spec ?? {}) as Fields;
  const location = `media-ingest:${config.id}/${
    options?.yamlPath ?? group.sidecar?.path ?? group.key
  }`;
  const entity = validateEnvelope({
    apiVersion: MEDIA_ASSET_API_VERSION,
    kind: MEDIA_ASSET_KIND,
    metadata: {
      ...metadata,
      name: metadata.name ?? toEntityName(group.title),
      title: metadata.title ?? group.title,
      annotations: {
        ...(metadata.annotations as Fields | undefined),
        // Last, so that a file can't say that it is another one.
        [ANNOTATION_LOCATION]: location,
        [ANNOTATION_ORIGIN_LOCATION]: location,
      },
    },
    spec: {
      ...(group.type && { type: group.type }),
      ...(group.duration && { duration: group.duration }),
      // YAML that a scan wrote has them already, unless someone took them out.
      ...(getScan(sidecar) ? {} : config.defaults),
      ...spec,
      files:
        spec.files === undefined || options?.anyFile
          ? spec.files ?? group.files
          : resolveFiles(spec.files, group, config.store),
    },
  });
  const { name, namespace } = entity.metadata;
  if (
    !KubernetesValidatorFunctions.isValidObjectName(name) ||
    (namespace !== undefined &&
      !KubernetesValidatorFunctions.isValidNamespace(namespace))
  ) {
    throw new InputError(
      `metadata: '${name}' or its namespace can't be used as a name`,
    );
  }
  const parsed = getMediaAssetSpec(entity)!;
  if (!parsed.success) {
    throw new InputError(parsed.errors.join('; '));
  }
  return entity;
}
