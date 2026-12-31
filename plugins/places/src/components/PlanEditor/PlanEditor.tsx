import { ResponseError } from '@backstage/errors';
import { useApi } from '@backstage/frontend-plugin-api';
import { useEntityRefLink } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Button,
  ButtonIcon,
  Card,
  CardBody,
  Flex,
  Grid,
  Link,
  Text,
  VisuallyHidden,
} from '@backstage/ui';
import {
  Point,
  getBounds,
  roomToFloor,
} from '@beverts312/backstage-plugin-places-common';
import { RiArrowGoBackLine, RiArrowGoForwardLine } from '@remixicon/react';
import {
  KeyboardEvent,
  PointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import useAsyncFn from 'react-use/lib/useAsyncFn';
import { placesApiRef } from '@beverts312/backstage-plugin-places-react';
import { Switch } from '../PlacePlanContent/Switch';
import { BuildingForm } from './BuildingForm';
import {
  Draft,
  EditorData,
  EditorItem,
  ItemChange,
  canRebase,
  changeItem,
  getItems,
  getProblems,
  getUnits,
  getWarnings,
  measureView,
  moveTo,
} from './draft';
import { EditablePlan, Handle, PlanPosition, positionOf } from './EditablePlan';
import { ItemList } from './ItemList';
import { ItemPanel, toRotation } from './ItemPanel';
import { panelProps, readKey, useFocusAfter } from './keys';
import { Drawing, formatLength } from './OutlinePlan';
import { distance, round } from './outlines';
import { RoomEditor } from './RoomEditor';
import { useDraft } from './useDraft';
import { usePointerDrag } from './usePointerDrag';
import { useUnsavedChangesGuard } from './useUnsavedChangesGuard';

/** How far from a wall something can be dropped to be put on it, in pixels. */
const WALL_REACH = 16;
/** In degrees. The field has all others. */
const ROTATION_STEP = 5;
/** What there is to draw on where nothing is measured yet. */
const EMPTY = {
  m: { width: 12, depth: 9 },
  ft: { width: 40, depth: 30 },
};
/** Around what is drawn, for more rooms, as a part of its size. */
const SPARE = 0.2;

export interface PlanEditorProps {
  /** What it is a plan of. */
  title: string;
  data: EditorData;
  /** The plan to start with. */
  viewId?: string;
  /** Gets what is saved now. */
  load: () => Promise<EditorData>;
  /** Both with the plan that was shown last. */
  onSaved: (viewId: string) => void;
  onCancel: (viewId: string) => void;
}

const isConflict = (error: Error) =>
  ResponseError.is(error) && error.statusCode === 409;

const messageOf = (error: Error) =>
  ResponseError.is(error) ? error.cause.message : error.message;

type Mode = 'things' | 'rooms' | 'building';

/** What is in the hand, and what letting go of it would do. */
interface Drag {
  entry: EditorItem;
  change?: ItemChange;
  /** Where it is, if it can't be put there. */
  refusedAt?: Point;
}

/** Draws the plans of a building and puts things on them, all in 2D. */
export function PlanEditor(props: PlanEditorProps) {
  const { title, load, onSaved, onCancel } = props;
  const placesApi = useApi(placesApiRef);
  const hrefOf = useEntityRefLink();
  const state = useDraft(props.data, props.viewId ?? props.data.views[0].id);
  const { data, draft, view: savedView, changes } = state;
  const [mode, setMode] = useState<Mode>(() =>
    savedView.drawable?.length &&
    !savedView.rooms.some(({ outline }) => outline)
      ? 'rooms'
      : 'things',
  );
  const isDrawingRooms = mode === 'rooms' && savedView.drawable !== undefined;
  /** An outline that is being drawn. */
  const [drawing, setDrawing] = useState<Drawing>();
  /** The doors and windows that the last change took away. */
  const [lost, setLost] = useState<string>();
  /** With the outline that is being dragged. */
  const [preview, setPreview] = useState<Draft>();
  const [selected, setSelected] = useState<string>();
  const [drag, setDrag] = useState<Drag>();
  /** What was let go of where it can't be. */
  const [refused, setRefused] = useState<EditorItem>();
  const [isRebased, setIsRebased] = useState(false);
  const plan = useRef<PlanPosition>(null);
  const pointer = usePointerDrag();
  const { root: container, focusPanel } = useFocusAfter();
  const [announcement, setAnnouncement] = useState('');
  /** Said before what is there after an undo. */
  const prefix = useRef('');
  useEffect(() => container.current?.focus(), [container]);
  useUnsavedChangesGuard(changes.length > 0);

  const [saving, save] = useAsyncFn(async () => {
    setIsRebased(false);
    await placesApi.saveLayouts(changes);
    onSaved(savedView.id);
    return true;
  }, [placesApi, changes, onSaved, savedView]);
  const [loading, takeLatest] = useAsyncFn(async () => {
    const latest = await load();
    if (!canRebase(data, latest, draft)) {
      throw new Error(
        'The units of the building changed, here or there, so your changes would be mixed up with the others. Cancel and make them again.',
      );
    }
    state.rebaseOn(latest);
    setIsRebased(true);
  }, [load, state, data, draft]);
  const isBusy = saving.loading || loading.loading || saving.value === true;

  // With what is in the hand where it would go.
  const shown =
    drag?.change && !drag.refusedAt
      ? changeItem(data, draft, drag.entry, drag.change)
      : preview ?? draft;
  const view = measureView(data, savedView, shown);
  const units = getUnits(data, draft);
  const items = getItems(data, shown, view);
  const current = items.find(({ key }) => key === selected);

  // Never smaller than what is saved, and not with what is in the hand, so that the
  // plan stays put while things move.
  const bounds = useMemo(() => {
    const extentOf = (of: Draft) => {
      const measured = measureView(data, savedView, of);
      return getBounds(
        ...(measured.building?.outlines ?? []),
        ...measured.rooms.map(({ outline }) => outline ?? []),
        getItems(data, of, measured).flatMap(entry => positionOf(entry) ?? []),
      );
    };
    const drawn = extentOf(draft);
    // In other units, what is saved says nothing.
    const saved = units === data.units ? extentOf({}) : drawn;
    const base =
      saved ?? (savedView.drawable && { x: 0, y: 0, ...EMPTY[units ?? 'm'] });
    if (!base) {
      return undefined;
    }
    const spare = isDrawingRooms
      ? Math.max(base.width, base.depth, 1) * SPARE
      : 0;
    const all = getBounds(
      ...[base, drawn ?? base].map(({ x, y, width, depth }) => [
        { x, y },
        { x: x + width, y: y + depth },
      ]),
    )!;
    return {
      x: all.x - spare,
      y: all.y - spare,
      width: all.width + 2 * spare,
      depth: all.depth + 2 * spare,
    };
  }, [data, draft, savedView, isDrawingRooms, units]);
  const problems = useMemo(() => getProblems(data, changes), [data, changes]);
  const warnings = useMemo(() => {
    const drawn = measureView(data, savedView, draft);
    return getWarnings(drawn, getItems(data, draft, drawn));
  }, [data, draft, savedView]);

  const announce = (text: string) => {
    setAnnouncement(`${prefix.current}${text}`);
    prefix.current = '';
  };
  const announced = useRef(draft);
  useEffect(() => {
    // The rooms say it themselves.
    if (announced.current !== draft && !isDrawingRooms) {
      const at = current?.item.position;
      const where = at
        ? `${formatLength(at.x, units)} from the left, ${formatLength(
            at.y,
            units,
          )} from the top`
        : 'not on the plan';
      announce(
        current && mode === 'things' ? `${current.item.title}: ${where}` : '',
      );
    }
    announced.current = draft;
  });

  const change = (entry: EditorItem, next: ItemChange, groupId?: string) => {
    setRefused(undefined);
    if ('position' in next && !next.position !== !entry.item.position) {
      // The panel has other fields then.
      focusPanel();
    }
    state.change(entry, next, groupId);
  };
  const move = (
    entry: EditorItem,
    to: Point,
    tolerance = 0,
    groupId?: string,
  ) => {
    const next = moveTo(entry, view, to, tolerance);
    if (next) {
      change(entry, next, groupId);
    } else {
      setRefused(entry);
    }
  };

  /** From the plan, with where it was, or from the list. */
  const startDrag = (event: PointerEvent, entry: EditorItem, at?: Point) => {
    const from = at && plan.current?.toFloor(event);
    const grip =
      at && from ? { x: at.x - from.x, y: at.y - from.y } : { x: 0, y: 0 };
    let last: Drag | undefined;
    pointer.start(event, {
      move: client => {
        const over = plan.current?.toFloor(client);
        const to = over && { x: over.x + grip.x, y: over.y + grip.y };
        const next =
          to && moveTo(entry, view, to, WALL_REACH / plan.current!.scale);
        last = to && { entry, change: next, refusedAt: next ? undefined : to };
        setSelected(entry.key);
        setRefused(undefined);
        setDrag(last);
      },
      end: isDone => {
        setDrag(undefined);
        if (isDone && last?.change) {
          change(entry, last.change);
        } else if (isDone && last) {
          setRefused(entry);
        }
      },
    });
  };

  const startHandle = (
    event: PointerEvent,
    entry: EditorItem,
    handle: Handle,
  ) => {
    const middle = positionOf(entry)!;
    const { size, rotation = 0 } = entry.item;
    let last: ItemChange | undefined;
    pointer.start(event, {
      move: client => {
        const to = plan.current?.toFloor(client);
        if (!to) {
          return;
        }
        const [dx, dy] = [to.x - middle.x, to.y - middle.y];
        if (handle === 'rotation') {
          // It is above the middle of what isn't turned.
          const degrees = (Math.atan2(dx, -dy) * 180) / Math.PI;
          last = {
            rotation: toRotation(
              Math.round(degrees / ROTATION_STEP) * ROTATION_STEP,
            ),
          };
        } else {
          const angle = (-rotation * Math.PI) / 180;
          const half = {
            x: Math.abs(dx * Math.cos(angle) - dy * Math.sin(angle)),
            y: Math.abs(dx * Math.sin(angle) + dy * Math.cos(angle)),
          };
          last = {
            size: {
              width: Math.max(round(half.x * 2), 0.01),
              depth: Math.max(round(half.y * 2), 0.01),
            },
          };
        }
        setDrag({ entry, change: last });
      },
      end: isDone => {
        setDrag(undefined);
        if (isDone && last) {
          change(entry, { size, ...last });
        }
      },
    });
  };

  const step = (go: () => void) => {
    setRefused(undefined);
    setLost(undefined);
    go();
  };
  const undo = () => {
    if (state.canUndo) {
      prefix.current = 'Undone. ';
      step(state.undo);
    }
  };
  const redo = () => {
    if (state.canRedo) {
      prefix.current = 'Redone. ';
      step(state.redo);
    }
  };
  /** For what is selected, unless that is a room. */
  const onEditKey = (event: KeyboardEvent) => {
    const key =
      current && mode === 'things' && !drag && !isBusy
        ? readKey(event, units)
        : undefined;
    if (!key || !current) {
      return;
    }
    event.preventDefault();
    // Or the plan would move with it.
    event.stopPropagation();
    const at = positionOf(current);
    if (key.kind === 'cancel') {
      setSelected(undefined);
      setRefused(undefined);
    } else if (at && key.kind === 'delete') {
      change(current, { position: undefined, floor: undefined });
    } else if (at && key.kind === 'move') {
      move(
        current,
        { x: at.x + key.by.x, y: at.y + key.by.y },
        0,
        `move ${current.key}`,
      );
    }
  };
  const onKeyDown = (event: KeyboardEvent) => {
    onEditKey(event);
    const isTyping = event.target instanceof HTMLInputElement;
    if (
      isTyping ||
      isBusy ||
      drag ||
      preview ||
      drawing ||
      !(event.ctrlKey || event.metaKey)
    ) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'z' || key === 'y') {
      event.preventDefault();
      if (key === 'y' || event.shiftKey) {
        redo();
      } else {
        undo();
      }
    }
  };

  const label = data.views.length > 1 ? `${title}, ${view.title}` : title;
  const failure = saving.error;
  /** Beside the plan, which would otherwise move when one appears. */
  const notices = (
    <>
      {lost && (
        <Alert
          status="warning"
          icon
          role="status"
          title="Doors or windows were removed"
          description={lost}
        />
      )}
      {problems.length > 0 && (
        <Alert
          status="danger"
          icon
          role="alert"
          title="This can't be saved yet"
          description={problems
            .map(({ title: room, problem }) => `${room}: ${problem}`)
            .join(' ')}
        />
      )}
      {warnings.overlaps.length > 0 && (
        <Alert
          status="warning"
          icon
          role="status"
          title="Some rooms overlap"
          description={warnings.overlaps
            .map(pair => pair.join(' and '))
            .join(', ')}
        />
      )}
      {warnings.outside.length > 0 && (
        <Alert
          status="warning"
          icon
          role="status"
          title="Some things are outside their room"
          description={warnings.outside
            .map(({ item, placeTitle }) => `${item.title} (${placeTitle})`)
            .join(', ')}
        />
      )}
    </>
  );

  return (
    <Card>
      <CardBody>
        {/* It only listens for the shortcuts of the buttons in it. */}
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
        <div
          ref={container}
          role="region"
          aria-label={`Editing ${title}`}
          aria-busy={isBusy}
          tabIndex={-1}
          // Before the buttons in it, which keep keys to themselves.
          onKeyDownCapture={onKeyDown}
          style={{
            outline: 'none',
            pointerEvents: isBusy ? 'none' : undefined,
          }}
        >
          <VisuallyHidden role="status">{announcement}</VisuallyHidden>
          <Flex direction="column" gap="4">
            <Flex justify="between" gap="4" style={{ flexWrap: 'wrap' }}>
              {data.views.length > 1 ? (
                <Switch
                  label="Floor"
                  options={data.views}
                  selected={view.id}
                  onChange={id => {
                    setSelected(undefined);
                    setRefused(undefined);
                    setDrawing(undefined);
                    setLost(undefined);
                    state.show(id);
                  }}
                />
              ) : (
                <span />
              )}
              <Flex gap="2" align="center" style={{ flexWrap: 'wrap' }}>
                {view.drawable && (
                  <Switch
                    label="What to edit"
                    options={[
                      { id: 'things', title: 'Things' },
                      {
                        id: 'rooms',
                        title: view.floor === undefined ? 'Places' : 'Rooms',
                      },
                      ...(data.floors?.length
                        ? [{ id: 'building', title: 'Heights and units' }]
                        : []),
                    ]}
                    selected={mode}
                    onChange={id => {
                      setRefused(undefined);
                      setDrawing(undefined);
                      setLost(undefined);
                      setMode(id as Mode);
                    }}
                  />
                )}
                <ButtonIcon
                  size="small"
                  variant="secondary"
                  aria-label="Undo"
                  icon={<RiArrowGoBackLine />}
                  isDisabled={!state.canUndo || isBusy || Boolean(drawing)}
                  onPress={undo}
                />
                <ButtonIcon
                  size="small"
                  variant="secondary"
                  aria-label="Redo"
                  icon={<RiArrowGoForwardLine />}
                  isDisabled={!state.canRedo || isBusy || Boolean(drawing)}
                  onPress={redo}
                />
                <Button
                  size="small"
                  variant="secondary"
                  isDisabled={isBusy}
                  onPress={() => onCancel(view.id)}
                >
                  Cancel
                </Button>
                <Button
                  size="small"
                  isDisabled={
                    changes.length === 0 ||
                    problems.length > 0 ||
                    Boolean(drawing)
                  }
                  isPending={saving.loading || saving.value === true}
                  onPress={save}
                >
                  Save
                </Button>
              </Flex>
            </Flex>

            {failure && !isRebased && !saving.loading && (
              <Alert
                status="danger"
                icon
                role="alert"
                title={
                  isConflict(failure)
                    ? 'Someone else saved this in the meantime'
                    : 'Could not save'
                }
                description={
                  isConflict(failure)
                    ? 'Your changes are still here. Get the new layout to put them on top of it.'
                    : `Your changes are still here. ${messageOf(failure)}`
                }
                customActions={
                  isConflict(failure) ? (
                    <Button
                      size="small"
                      variant="secondary"
                      isPending={loading.loading}
                      onPress={takeLatest}
                    >
                      Get the new layout
                    </Button>
                  ) : undefined
                }
              />
            )}
            {loading.error && !isRebased && (
              <Alert
                status="danger"
                icon
                role="alert"
                title="Could not get the new layout"
                description={messageOf(loading.error)}
              />
            )}
            {isRebased && (
              <Alert
                status="info"
                icon
                role="status"
                title="This is the new layout, with your changes on top"
                description="Nothing of yours is saved yet."
              />
            )}

            {mode === 'building' && (
              <BuildingForm
                data={data}
                draft={draft}
                notices={notices}
                onChange={state.apply}
              />
            )}
            {isDrawingRooms && bounds && (
              <RoomEditor
                // Another floor starts zoomed out, with nothing selected.
                key={view.id}
                label={label}
                data={data}
                draft={draft}
                view={view}
                items={items}
                bounds={bounds}
                drawing={drawing}
                notices={notices}
                onDraw={setDrawing}
                onPreview={setPreview}
                onAnnounce={announce}
                onChange={(next, gone, groupId) => {
                  const room = view.rooms.find(({ ref }) => ref === gone?.ref);
                  const isLost = room && gone?.openings.length;
                  // While a key is held, what the first steps took stays there.
                  if (isLost || !groupId) {
                    setLost(
                      isLost
                        ? `${gone.openings
                            .map(
                              ({ type, from, to }) =>
                                `A ${type} of ${formatLength(
                                  distance(from, to),
                                  units,
                                )}`,
                            )
                            .join(', ')} in ${
                            room.title
                          }, as the wall is gone or too short. Undo brings back what was there.`
                        : undefined,
                    );
                  }
                  state.apply(next, groupId);
                }}
              />
            )}
            {!(isDrawingRooms && bounds) && mode !== 'building' && (
              <Grid.Root columns={{ initial: '1', md: '3' }} gap="4">
                <Grid.Item colSpan={{ initial: '1', md: '2' }}>
                  {bounds ? (
                    <EditablePlan
                      // Another floor starts zoomed out.
                      key={view.id}
                      positionRef={plan}
                      label={label}
                      view={view}
                      bounds={bounds}
                      items={items}
                      selected={selected}
                      refused={
                        drag?.refusedAt && {
                          key: drag.entry.key,
                          at: drag.refusedAt,
                        }
                      }
                      onSelect={key => {
                        if (!pointer.hasJustDragged.current) {
                          setSelected(key);
                        }
                      }}
                      onDrag={startDrag}
                      onDragHandle={startHandle}
                    />
                  ) : (
                    <Text as="p" color="secondary">
                      Nothing is measured here yet, so nothing can be put on it.
                    </Text>
                  )}
                </Grid.Item>
                <Grid.Item>
                  <Flex direction="column" gap="4">
                    {notices}
                    {refused && (
                      <Alert
                        status="warning"
                        icon
                        role="alert"
                        title={`${refused.item.title} can't go there`}
                        description={
                          <>
                            It is in {refused.placeTitle}
                            {refused.room?.outline
                              ? ', and has to stay inside it. '
                              : ', which is not measured yet. '}
                            {refused.item.href && (
                              <Link
                                href={hrefOf(refused.item.ref)}
                                target="_blank"
                              >
                                Change its place on its page
                              </Link>
                            )}
                          </>
                        }
                      />
                    )}
                    {current && (
                      <Flex
                        direction="column"
                        gap="2"
                        role="group"
                        aria-label={current.item.title}
                        {...panelProps}
                      >
                        <Text as="h3" weight="bold">
                          {current.item.title}
                        </Text>
                        <ItemPanel
                          key={current.key}
                          entry={current}
                          units={units}
                          onChange={next => change(current, next)}
                          onMove={position =>
                            move(
                              current,
                              current.room
                                ? roomToFloor(position, current.room.outline!)
                                : position,
                            )
                          }
                          onPlace={() => {
                            const area = current.room
                              ? getBounds(current.room.outline!)
                              : bounds;
                            if (area) {
                              // The middle of a room with a corner missing can
                              // be outside it.
                              move(
                                current,
                                {
                                  x: area.x + area.width / 2,
                                  y: area.y + area.depth / 2,
                                },
                                Infinity,
                              );
                            }
                          }}
                        />
                      </Flex>
                    )}
                    <ItemList
                      label={`Everything in ${label}`}
                      view={view}
                      items={items}
                      selected={selected}
                      onSelect={setSelected}
                      onDrag={startDrag}
                    />
                  </Flex>
                </Grid.Item>
              </Grid.Root>
            )}
          </Flex>
        </div>
      </CardBody>
    </Card>
  );
}
