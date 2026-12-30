import { useMemo, useState } from 'react';
import {
  Draft,
  EditorData,
  EditorItem,
  ItemChange,
  changeItem,
  getChanges,
  rebase,
} from './draft';

/** A draft, and the plan on which it was changed. */
interface Step {
  draft: Draft;
  viewId: string;
}

/** How long after a change the next one can still be a part of it, in ms. */
const GROUP_TIME = 1000;

interface State {
  /** What the last change was a part of, such as moving something by keys. */
  group?: { id: string; at: number };
  data: EditorData;
  viewId: string;
  draft: Draft;
  /** The last one is the one before the current. */
  undone: Step[];
  done: Step[];
}

/** The changes that aren't saved yet, with undo and redo. */
export function useDraft(initial: EditorData, initialViewId: string) {
  const [state, setState] = useState<State>({
    data: initial,
    viewId: initialViewId,
    draft: {},
    undone: [],
    done: [],
  });
  const { data, viewId, draft, done, undone } = state;
  const changes = useMemo(() => getChanges(data, draft), [data, draft]);
  /**
   * One step to undo, with those right before it that have the same `groupId`,
   * such as for a key that is held.
   */
  const apply = (
    next: (data: EditorData, draft: Draft) => Draft,
    groupId?: string,
  ) => {
    const at = Date.now();
    setState(current => {
      const { group } = current;
      const isMore =
        groupId !== undefined &&
        group?.id === groupId &&
        at - group.at < GROUP_TIME;
      return {
        ...current,
        draft: next(current.data, current.draft),
        done: isMore
          ? current.done
          : [...current.done, { draft: current.draft, viewId: current.viewId }],
        undone: [],
        group: groupId === undefined ? undefined : { id: groupId, at },
      };
    });
  };

  return {
    data,
    changes,
    draft,
    view: data.views.find(({ id }) => id === viewId) ?? data.views[0],
    canUndo: done.length > 0,
    canRedo: undone.length > 0,
    show: (id: string) => setState(current => ({ ...current, viewId: id })),
    apply,
    change: (
      item: Pick<EditorItem, 'placeRef' | 'item'>,
      change: ItemChange,
      groupId?: string,
    ) =>
      apply((from, before) => changeItem(from, before, item, change), groupId),
    /** Also shows the plan on which the change was. */
    undo: () =>
      setState(current => {
        const step = current.done[current.done.length - 1];
        return step
          ? {
              ...current,
              ...step,
              group: undefined,
              done: current.done.slice(0, -1),
              undone: [
                ...current.undone,
                { draft: current.draft, viewId: step.viewId },
              ],
            }
          : current;
      }),
    redo: () =>
      setState(current => {
        const step = current.undone[current.undone.length - 1];
        return step
          ? {
              ...current,
              ...step,
              group: undefined,
              undone: current.undone.slice(0, -1),
              done: [
                ...current.done,
                { draft: current.draft, viewId: step.viewId },
              ],
            }
          : current;
      }),
    /** Goes on from what is saved now, with the changes on top. */
    rebaseOn: (latest: EditorData) =>
      setState(current => {
        const move = (step: Step) => ({
          ...step,
          draft: rebase(current.data, latest, step.draft),
        });
        return {
          data: latest,
          viewId: current.viewId,
          draft: rebase(current.data, latest, current.draft),
          done: current.done.map(move),
          undone: current.undone.map(move),
        };
      }),
  };
}

export type DraftState = ReturnType<typeof useDraft>;
