import {
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
  DEFAULT_NAMESPACE,
  Entity,
  entityEnvelopeSchemaValidator,
  KubernetesValidatorFunctions,
} from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import {
  getMediaAssetSpec,
  getMediaCollectionSpec,
  MEDIA_ASSET_API_VERSION,
} from '@beverts312/backstage-plugin-media-common';
import { parseAllDocuments } from 'yaml';

const validateEnvelope = entityEnvelopeSchemaValidator<Entity>();

/**
 * Reads the YAML of one asset or collection, which has to have the name of its folder, so
 * that no two can be the same one. Throws if it isn't valid.
 */
export function parseMediaEntity(
  text: string,
  options: {
    kind: 'MediaAsset' | 'MediaCollection';
    name: string;
    location: string;
  },
): Entity {
  const { kind, name, location } = options;
  const documents = parseAllDocuments(text);
  if (documents.length !== 1) {
    throw new InputError('It must have exactly one entity');
  }
  if (documents[0].errors.length) {
    // The first line. The others quote the file.
    throw new InputError(documents[0].errors[0].message.split('\n')[0]);
  }
  const entity = validateEnvelope(documents[0].toJS({ maxAliasCount: 100 }));
  if (entity.kind !== kind || entity.apiVersion !== MEDIA_ASSET_API_VERSION) {
    throw new InputError(
      `It must have kind: ${kind} and apiVersion: ${MEDIA_ASSET_API_VERSION}`,
    );
  }
  const { namespace = DEFAULT_NAMESPACE } = entity.metadata;
  if (
    entity.metadata.name !== name ||
    !KubernetesValidatorFunctions.isValidObjectName(name)
  ) {
    throw new InputError(
      `metadata.name: It must be the name of its folder, ${name}`,
    );
  }
  if (namespace !== DEFAULT_NAMESPACE) {
    throw new InputError(
      `metadata.namespace: It must be ${DEFAULT_NAMESPACE}, or left out`,
    );
  }
  const spec = (getMediaAssetSpec(entity) ?? getMediaCollectionSpec(entity))!;
  if (!spec.success) {
    throw new InputError(spec.errors.join('; '));
  }
  return {
    ...entity,
    metadata: {
      ...entity.metadata,
      annotations: {
        ...entity.metadata.annotations,
        // Last, so that a file can't say that it is another one.
        [ANNOTATION_LOCATION]: location,
        [ANNOTATION_ORIGIN_LOCATION]: location,
      },
    },
  };
}
