import {
  Entity,
  RELATION_PART_OF,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  CatalogApi,
  entityPresentationSnapshot,
} from '@backstage/plugin-catalog-react';
import {
  getPlaceSpec,
  PLACE_KIND,
} from '@beverts312/backstage-plugin-places-common';

const titleOf = (entity: Entity) =>
  entityPresentationSnapshot(entity).primaryTitle;

const byTitle = (a: { title: string }, b: { title: string }) =>
  a.title.localeCompare(b.title, undefined, { numeric: true });

/** The refs of the places that something is in. @public */
export const placesOf = (entity: Entity) =>
  (entity.relations ?? [])
    .filter(
      ({ type, targetRef }) =>
        type === RELATION_PART_OF && targetRef.startsWith('place:'),
    )
    .map(({ targetRef }) => targetRef);

/**
 * Every place that something can be put in, with a title that also has its building
 * and floor. Makes one request.
 *
 * @public
 */
export async function getPlaceOptions(
  catalogApi: CatalogApi,
): Promise<{ ref: string; title: string }[]> {
  const { items } = await catalogApi.getEntities({
    filter: { kind: PLACE_KIND },
    fields: ['apiVersion', 'kind', 'metadata', 'spec'],
  });
  const places = new Map(
    items.flatMap(entity => {
      const parsed = getPlaceSpec(entity);
      return parsed?.success
        ? [
            [
              stringifyEntityRef(entity),
              { title: titleOf(entity), spec: parsed.data },
            ] as const,
          ]
        : [];
    }),
  );
  return [...places]
    .map(([ref, { title, spec }]) => {
      if (spec.type === 'building') {
        return { ref, title };
      }
      const building = places.get(spec.parent);
      const floors =
        building?.spec.type === 'building' ? building.spec.floors : [];
      const floor =
        spec.type === 'room'
          ? floors.find(({ id }) => id === spec.floor)
          : undefined;
      const path = [
        building?.title ?? entityPresentationSnapshot(spec.parent).primaryTitle,
        ...(floor ? [floor.title ?? floor.id] : []),
        title,
      ];
      return { ref, title: path.join(' › ') };
    })
    .sort(byTitle);
}
