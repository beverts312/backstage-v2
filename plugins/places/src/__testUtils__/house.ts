import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  getPlaceSpec,
  getSpecLayout,
} from '@beverts312/backstage-plugin-places-common';
import {
  PlacesApi,
  VersionedLayout,
} from '@beverts312/backstage-plugin-places-react';

export const place = (
  name: string,
  spec: Record<string, unknown>,
  title?: string,
): Entity => ({
  apiVersion: 'places.beverts312.io/v1alpha1',
  kind: 'Place',
  metadata: { name, title },
  spec: { owner: 'home', ...spec } as Entity['spec'],
});

export const resource = (name: string, title?: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name, title },
  spec: { type: 'kasa-light', owner: 'home' },
});

/** Adds relations between places and what is in them, as the backend does. */
export function relate(entities: Entity[], more: [string, string][] = []) {
  const pairs = [...more];
  for (const entity of entities) {
    const ref = stringifyEntityRef(entity);
    const parsed = getPlaceSpec(entity);
    if (parsed?.success) {
      pairs.push(
        ...parsed.data.contents.map((item): [string, string] => [
          item.ref,
          ref,
        ]),
      );
      if (parsed.data.type !== 'building') {
        pairs.push([ref, parsed.data.parent]);
      }
    }
  }
  return entities.map(entity => {
    const ref = stringifyEntityRef(entity);
    return {
      ...entity,
      relations: pairs.flatMap(([part, whole]) => [
        ...(part === ref ? [{ type: 'partOf', targetRef: whole }] : []),
        ...(whole === ref ? [{ type: 'hasPart', targetRef: part }] : []),
      ]),
    };
  });
}

/** A house with something of every kind that a plan has to deal with. */
export const house = () =>
  relate(
    [
      place(
        'house',
        {
          type: 'building',
          category: 'house',
          address: {
            street: '1 Example Street',
            city: 'Springfield',
            region: 'IL',
            postalCode: '00000',
          },
          units: 'ft',
          floors: [{ id: 'ground', title: 'Ground floor' }, { id: 'up' }],
          contents: [
            { ref: 'meter', floor: 'ground', position: { x: 5, y: 5 } },
            { ref: 'solar' },
          ],
        },
        'My house',
      ),
      place(
        'office',
        {
          type: 'room',
          category: 'study',
          parent: 'house',
          floor: 'ground',
          outline: { x: 0, y: 0, width: 10, depth: 12 },
          contents: [
            { ref: 'lamp', position: { x: 1, y: 1 } },
            { ref: 'gone', position: { x: 8, y: 8 } },
          ],
        },
        'Office',
      ),
      place(
        'bedroom',
        {
          type: 'room',
          parent: 'house',
          floor: 'up',
          outline: { x: 0, y: 0, width: 10, depth: 10 },
        },
        'Bedroom',
      ),
      place('garage', { type: 'room', parent: 'house' }, 'Garage'),
      place(
        'attic',
        {
          type: 'room',
          parent: 'house',
          floor: 'roof',
          outline: { x: 0, y: 0, width: 5, depth: 5 },
        },
        'Attic',
      ),
      resource('meter', 'Meter'),
      resource('solar', 'Solar panels'),
      resource('lamp', 'Lamp'),
      resource('printer', 'Printer'),
    ],
    // By the annotation on the printer.
    [['resource:default/printer', 'place:default/office']],
  );

/** A places API with these layouts. */
export const layoutsOf = (layouts: VersionedLayout[] = []) => ({
  hasBackend: jest.fn(async () => true),
  setPlaces: jest.fn<
    ReturnType<PlacesApi['setPlaces']>,
    Parameters<PlacesApi['setPlaces']>
  >(),
  getLayouts: jest.fn(async (refs: string[]) =>
    layouts.filter(({ placeRef }) => refs.includes(placeRef)),
  ),
  saveLayouts: jest.fn(async (saved: VersionedLayout[]) => {
    layouts.push(...saved);
  }),
  getLayoutHistory: jest.fn<
    ReturnType<PlacesApi['getLayoutHistory']>,
    [string, number?]
  >(async () => ({ saves: [], hasMore: false })),
  getLayoutsAt: jest.fn<
    ReturnType<PlacesApi['getLayoutsAt']>,
    [string, number]
  >(async () => {
    throw new Error('No such version');
  }),
  restoreLayouts: jest.fn(async (_buildingRef: string, _saveId: number) => {}),
});

/** Takes the measurements out of places, as they are once they are imported. */
export function split(entities: Entity[]) {
  const layouts: VersionedLayout[] = [];
  const bare = entities.map((entity): Entity => {
    const parsed = getPlaceSpec(entity);
    if (!parsed?.success) {
      return entity;
    }
    const layout = getSpecLayout(parsed.data);
    if (layout) {
      const placeRef = stringifyEntityRef(entity);
      layouts.push({ placeRef, version: 1, layout });
    }
    const { units, outline, openings, height, floors, contents, ...spec } =
      entity.spec as any;
    return {
      ...entity,
      spec: {
        ...spec,
        ...(floors && {
          floors: floors.map(({ id, title }: any) => ({ id, title })),
        }),
        ...(contents && {
          contents: contents.map(({ ref }: any) => ({ ref })),
        }),
      },
    };
  });
  return { entities: bare, layouts };
}
