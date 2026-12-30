import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { entityPresentationSnapshot } from '@backstage/plugin-catalog-react';
import { Button } from '@backstage/ui';
import { RiPencilLine } from '@remixicon/react';
import { useEffect, useRef, useState } from 'react';
import { BuildingContents } from '../../api';
import type { EditorData } from '../PlanEditor/draft';
import { BuildingView } from './views';

/** The refs of the rooms and outdoor places that are on a floor. */
const getDrawable = ({ floors, outdoors }: BuildingContents) =>
  new Set([
    ...floors.flatMap(({ rooms }) => rooms.map(({ ref }) => ref)),
    ...(outdoors?.places ?? [])
      .filter(({ floor }) => floor !== undefined)
      .map(({ ref }) => ref),
  ]);

/** Whether anything is measured there, to put something on, or can be drawn. */
export const canEdit = (
  contents: BuildingContents,
  { isOnly3d, rooms, items = [] }: BuildingView,
) => {
  const drawable = getDrawable(contents);
  return (
    !isOnly3d &&
    (rooms.some(({ ref }) => drawable.has(ref)) ||
      items.some(({ position }) => position))
  );
};

/** All plans of a building, as changes on any of them are saved together. */
export function toEditorData(
  building: Entity,
  contents: BuildingContents & { views: BuildingView[] },
): EditorData {
  const { views, floors, elsewhere, layouts, units, outdoors } = contents;
  const drawable = getDrawable(contents);
  return {
    views: views
      .filter(({ isOnly3d }) => !isOnly3d)
      .map(({ id, title, rooms, building: around }) => ({
        id,
        title,
        rooms,
        building: around,
        ...(around && {
          levels: (outdoors?.places ?? []).flatMap(({ floor }) => floor ?? []),
        }),
        floor: floors.find(floor => floor.id === id)?.id,
        drawable: rooms.map(({ ref }) => ref).filter(ref => drawable.has(ref)),
      })),
    own: {
      ref: stringifyEntityRef(building),
      title: entityPresentationSnapshot(building).primaryTitle,
      items: [
        ...floors.flatMap(({ id, items }) =>
          items.map(item => ({ ...item, floor: id })),
        ),
        ...elsewhere.items,
      ],
    },
    layouts,
    units,
    floors: floors.map(({ id, title }) => ({ id, title })),
  };
}

/**
 * What is being edited, as it was at the start, so that nothing which is loaded in
 * the meantime takes the editor and its changes away.
 */
export function useEditing<T>(state: {
  value?: T;
  error?: Error;
  retry: () => void;
}) {
  const [editing, setEditing] = useState<{
    contents: T;
    viewId?: string;
    /** What was there when it was saved. It stays until there is something new. */
    old?: T;
  }>();
  const [hasStopped, setHasStopped] = useState(false);
  const stop = () => {
    setEditing(undefined);
    setHasStopped(true);
  };
  const isDone =
    editing?.old !== undefined && (state.error || state.value !== editing.old);
  if (isDone) {
    stop();
  }
  return {
    contents: isDone ? undefined : editing?.contents,
    viewId: editing?.viewId,
    /** Whether it was just closed, rather than never opened. */
    hasStopped,
    start: (contents: T, viewId?: string) => setEditing({ contents, viewId }),
    stop,
    /** Closes it once what was saved is loaded. */
    finish: () => {
      setEditing(current => current && { ...current, old: state.value });
      state.retry();
    },
  };
}

export function EditButton(props: {
  /** Whether it gets focus when it appears. */
  isFocused: boolean;
  onPress: () => void;
}) {
  const { isFocused, onPress } = props;
  const button = useRef<HTMLButtonElement>(null);
  const first = useRef(isFocused);
  useEffect(() => {
    if (first.current) {
      button.current?.focus();
    }
  }, []);
  return (
    <Button
      ref={button}
      size="small"
      variant="secondary"
      iconStart={<RiPencilLine />}
      onPress={onPress}
    >
      Edit
    </Button>
  );
}
