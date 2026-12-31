import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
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

/** By the ref of what is moved, the place to put it in, or none. */
export type Placements = ReadonlyMap<string, string | undefined>;

/**
 * What to change in the files so that each of the `placements` is only in its place, or in
 * none. If a place already has it, its position there stays.
 *
 * A file or place with a mistake is left alone.
 *
 * @param onSkip - Gets why a file or place was left alone.
 */
export function editPlacements(
  files: RepoFile[],
  placements: Placements,
  onSkip: (message: string) => void,
): {
  changes: FileChange[];
  /** Every place in the files, with the mistake in it if there is one. */
  places: Map<string, string | undefined>;
} {
  const places = new Map<string, string | undefined>();
  const changes = files.flatMap(({ path, content }): FileChange[] => {
    let inFile: Entity[];
    try {
      inFile = getPlaces(content);
    } catch (error) {
      onSkip(`${path}: ${(error as Error).message}`);
      return [];
    }
    let edited = content;
    for (const place of inFile) {
      const placeRef = stringifyEntityRef(place);
      const parsed = getPlaceSpec(place)!;
      if (!parsed.success) {
        const mistake = `${placeRef} has a mistake: ${parsed.errors.join(
          '; ',
        )}`;
        places.set(placeRef, mistake);
        onSkip(`${path}: ${mistake}`);
        continue;
      }
      places.set(placeRef, undefined);
      // As written, in the same order as what was parsed.
      const written = (place.spec?.contents ?? []) as object[];
      const refs = parsed.data.contents.map(({ ref }) => ref);
      const kept = written.filter(
        (_, i) =>
          !placements.has(refs[i]) || placements.get(refs[i]) === placeRef,
      );
      const added = [...placements]
        .filter(([ref, target]) => target === placeRef && !refs.includes(ref))
        .map(([ref]) => ({ ref }));
      if (kept.length === written.length && !added.length) {
        continue;
      }
      const { contents: _, ...spec } = place.spec!;
      const contents = [...kept, ...added];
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
  return { changes, places };
}
