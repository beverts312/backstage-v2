import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { InputError, NotFoundError } from '@backstage/errors';
import {
  FileChange,
  RepoFile,
  updateEntityInYaml,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  getPlaceSpec,
  isPlace,
} from '@beverts312/backstage-plugin-places-common';
import { parseAllDocuments } from 'yaml';

/** The places in a file. Throws if it isn't valid YAML. */
function getPlaces(content: string): Entity[] {
  return [...parseAllDocuments(content)].flatMap(doc => {
    if (doc.errors.length) {
      // Only the code, as the message quotes the file.
      throw new InputError(`Not valid YAML: ${doc.errors[0].code}`);
    }
    const entity = doc.toJS();
    return entity?.metadata?.name && isPlace(entity) ? [entity] : [];
  });
}

/**
 * What to change in the files so that something is only in `placeRef`, or in no
 * place without it. If a place already has it, its position there stays.
 *
 * A file or place with a mistake is left alone, unless it is `placeRef` itself.
 *
 * @param options.onSkip - Gets why a file or place was left alone.
 */
export function editPlacements(
  files: RepoFile[],
  options: {
    entityRef: string;
    placeRef?: string;
    onSkip: (message: string) => void;
  },
): { changes: FileChange[]; placeRefs: Set<string> } {
  const { entityRef, placeRef, onSkip } = options;
  /** Every place in the files. */
  const placeRefs = new Set<string>();
  const changes = files.flatMap(({ path, content }): FileChange[] => {
    let places: Entity[];
    try {
      places = getPlaces(content);
    } catch (error) {
      onSkip(`${path}: ${(error as Error).message}`);
      return [];
    }
    let edited = content;
    for (const place of places) {
      const ref = stringifyEntityRef(place);
      const isTarget = ref === placeRef;
      const parsed = getPlaceSpec(place)!;
      placeRefs.add(ref);
      if (!parsed.success) {
        const message = `${ref} has a mistake: ${parsed.errors.join('; ')}`;
        if (isTarget) {
          throw new InputError(message);
        }
        onSkip(`${path}: ${message}`);
        continue;
      }
      // As written, in the same order as what was parsed.
      const written = (place.spec?.contents ?? []) as object[];
      const isIt = (_: object, i: number) =>
        parsed.data.contents[i].ref === entityRef;
      const has = written.some(isIt);
      if (has === isTarget) {
        continue;
      }
      const { contents: _, ...spec } = place.spec!;
      const contents = isTarget
        ? [...written, { ref: entityRef }]
        : written.filter((item, i) => !isIt(item, i));
      const { kind, metadata } = place;
      edited = updateEntityInYaml(
        edited,
        {
          kind,
          namespace: metadata.namespace ?? 'default',
          name: metadata.name,
        },
        { ...place, spec: contents.length ? { ...spec, contents } : spec },
      );
    }
    return edited === content ? [] : [{ path, content: edited }];
  });
  if (placeRef && !placeRefs.has(placeRef)) {
    throw new NotFoundError(`${placeRef} is not in the catalog repo`);
  }
  return { changes, placeRefs };
}
