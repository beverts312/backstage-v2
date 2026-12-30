import { Alert, Button, Flex, Grid, Text } from '@backstage/ui';
import {
  Bounds,
  Opening,
  Point,
  getBounds,
} from '@beverts312/backstage-plugin-places-common';
import {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent,
  PointerEvent,
  ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Draft,
  EditorData,
  EditorItem,
  EditorView,
  changePlace,
  getLost,
  getUnits,
  movePlace,
  removeOutline,
  reshapePlace,
} from './draft';
import { PlanPosition } from './EditablePlan';
import { Field } from './ItemPanel';
import {
  Drawing,
  OutlinePart,
  OutlinePlan,
  formatArea,
  formatLength,
  getDrawnOutline,
  openingName,
} from './OutlinePlan';
import {
  Reshape,
  SnapTargets,
  addCorner,
  addOpening,
  checkOutline,
  distance,
  isRectangle,
  locateOpening,
  moveCorner,
  moveSide,
  openingAt,
  rectangleOf,
  removeCorner,
  resizeRectangle,
  round,
  setLength,
  sidesOf,
  slideOpening,
  snapMove,
  snapPoint,
  snapSide,
  tidy,
  toGrid,
} from './outlines';
import { GRID, panelProps, readKey, useFocusAfter } from './keys';
import { CornerForm, RectangleForm } from './DrawForm';
import { usePointerDrag } from './usePointerDrag';

/** How near something has to be to snap to it, in pixels. */
const SNAP_REACH = 10;
/** Of new doors and windows, which can be changed. */
const WIDTHS = { m: { door: 0.8, window: 1 }, ft: { door: 2.5, window: 3 } };

type Change = (data: EditorData, draft: Draft) => Draft;
type Client = Pick<PointerEvent, 'clientX' | 'clientY' | 'shiftKey'>;

/** Draws the rooms and outdoor places of a plan, and changes their shape. */
export function RoomEditor(props: {
  label: string;
  data: EditorData;
  draft: Draft;
  /** With the outlines of the draft, and of what is in the hand. */
  view: EditorView;
  items: EditorItem[];
  bounds: Bounds;
  drawing?: Drawing;
  /** What is wrong with the plan. */
  notices: ReactNode;
  onDraw: (drawing: Drawing | undefined) => void;
  /** Shows a change that isn't made yet, while something is dragged. */
  onPreview: (draft: Draft | undefined) => void;
  /** With the doors and windows that it takes away. */
  onChange: (
    change: Change,
    lost?: { ref: string; openings: Opening[] },
    /** Of changes that are undone together. */
    groupId?: string,
  ) => void;
  /** Says what changed to screen readers. */
  onAnnounce: (text: string) => void;
}) {
  const { label, data, draft, view, items, bounds, drawing } = props;
  const { notices, onDraw, onPreview, onChange, onAnnounce } = props;
  const units = getUnits(data, draft);
  const [selected, setSelected] = useState<string>();
  const [part, setPart] = useState<OutlinePart>();
  const plan = useRef<PlanPosition>(null);
  const pointer = usePointerDrag();
  const { root, focusPanel, focusPart } = useFocusAfter();
  const withUnits = (text: string) => (units ? `${text} (${units})` : text);

  useEffect(() => {
    if (!drawing) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onDraw(undefined);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawing, onDraw]);

  const isDrawing = drawing !== undefined;
  const wasDrawing = useRef(isDrawing);
  useEffect(() => {
    // The button that started or ended it is gone.
    if (wasDrawing.current !== isDrawing) {
      wasDrawing.current = isDrawing;
      focusPanel();
    }
  }, [isDrawing, focusPanel]);

  const canDraw = (ref: string) => view.drawable?.includes(ref) ?? false;
  const current = view.rooms.find(({ ref }) => ref === selected);
  const outline = current?.outline;
  // There may be fewer after an undo.
  const partCount =
    part?.kind === 'opening' ? current?.openings?.length : outline?.length;
  const currentPart =
    part && outline && part.index < (partCount ?? 0) ? part : undefined;
  const select = (ref: string | undefined, next?: OutlinePart) => {
    setSelected(ref);
    setPart(next);
  };

  /** Without `ref`, which is what changes. */
  const targetsFor = (ref: string, corners: Point[] = []): SnapTargets => ({
    outlines: [
      ...view.rooms.flatMap(room =>
        room.outline && room.ref !== ref ? [room.outline] : [],
      ),
      ...(view.building?.outlines ?? []),
    ],
    corners,
    grid: GRID[units ?? 'm'],
    reach: SNAP_REACH / plan.current!.scale,
  });
  const snap = (
    point: Point,
    client: Pick<Client, 'shiftKey'>,
    ref: string,
    corners?: Point[],
  ): Point =>
    client.shiftKey
      ? { x: round(point.x), y: round(point.y) }
      : snapPoint(point, targetsFor(ref, corners));

  const reshape = (ref: string, next: Reshape, groupId?: string) =>
    onChange(
      (from, before) => reshapePlace(from, before, ref, next),
      { ref, openings: getLost(data, draft, ref, next) },
      groupId,
    );
  const setOpenings = (ref: string, openings: Opening[], groupId?: string) =>
    onChange(
      (from, before) => changePlace(from, before, ref, { openings }),
      undefined,
      groupId,
    );
  const moveBy = (ref: string, by: Point, groupId?: string) =>
    onChange(
      (from, before) => movePlace(from, before, ref, by),
      undefined,
      groupId,
    );
  const takeOff = (ref: string) => {
    setPart(undefined);
    focusPanel();
    onChange((from, before) => removeOutline(from, before, ref), {
      ref,
      openings: getLost(data, draft, ref, undefined),
    });
  };
  const takeAwayOpening = (ref: string, openings: Opening[], index: number) => {
    setPart(undefined);
    focusPanel();
    setOpenings(
      ref,
      openings.filter((_, i) => i !== index),
    );
  };
  const takeAwayCorner = (ref: string, corners: Point[], index: number) => {
    setPart(undefined);
    focusPanel();
    reshape(ref, removeCorner(corners, index));
  };

  /** What is selected, once it has another shape. */
  const partAfter = (
    { kind, index }: OutlinePart,
    count: number,
    next: Reshape,
  ): OutlinePart | undefined => {
    if (kind === 'wall') {
      const side = next.sides?.[index];
      return side === undefined ? undefined : { kind, index: side };
    }
    // With one less, it became one with the corner beside it.
    return next.outline.length === count ? { kind, index } : undefined;
  };

  const nudge = (by: Point) => {
    if (!current || !outline) {
      return;
    }
    const groupId = `move ${current.ref} ${currentPart?.kind}`;
    if (!currentPart) {
      moveBy(current.ref, by, groupId);
      return;
    }
    const { kind, index } = currentPart;
    if (kind === 'opening') {
      const { openings = [] } = current;
      const next = slideOpening(openings[index], outline, by, tidy);
      // It only goes along its wall.
      if (distance(next.from, openings[index].from) > 0) {
        setOpenings(
          current.ref,
          openings.map((other, i) => (i === index ? next : other)),
          groupId,
        );
      }
      return;
    }
    const corner = outline[index];
    const out = kind === 'wall' ? snapSide(outline, index, by) : by;
    if (!out.x && !out.y) {
      return;
    }
    const next =
      kind === 'wall'
        ? moveSide(outline, index, out)
        : moveCorner(outline, index, {
            x: tidy(corner.x + by.x),
            y: tidy(corner.y + by.y),
          });
    const after = partAfter(currentPart, outline.length, next);
    setPart(after);
    if (!after) {
      focusPanel();
    } else if (after.index !== index) {
      focusPart();
    }
    reshape(current.ref, next, groupId);
  };

  const onKeyDown = (event: ReactKeyboardEvent) => {
    const key = drawing ? undefined : readKey(event, units);
    if (!key || !current) {
      return;
    }
    event.preventDefault();
    // Or the plan would move with it.
    event.stopPropagation();
    if (key.kind === 'move') {
      nudge(key.by);
    } else if (key.kind === 'cancel') {
      // First the part, and then the room.
      select(currentPart ? current.ref : undefined);
      if (currentPart) {
        focusPanel();
      }
    } else if (!outline) {
      // There is nothing to take away.
    } else if (!currentPart) {
      takeOff(current.ref);
    } else if (currentPart.kind === 'opening') {
      takeAwayOpening(current.ref, current.openings ?? [], currentPart.index);
    } else if (currentPart.kind === 'corner' && outline.length > 3) {
      takeAwayCorner(current.ref, outline, currentPart.index);
    }
  };

  /** What is selected, in words. */
  const describe = (): string | undefined => {
    if (!current) {
      return undefined;
    }
    if (!outline) {
      return `${current.title} is not on the plan`;
    }
    const length = (value: number) => formatLength(value, units);
    if (!currentPart) {
      const { x, y } = getBounds(outline)!;
      return `${current.title}: ${length(x)} from the left, ${length(
        y,
      )} from the top, ${formatArea(outline, units)}`;
    }
    const { kind, index } = currentPart;
    if (kind === 'opening') {
      const { openings = [] } = current;
      const { side, start, width } = locateOpening(openings[index], outline);
      return `${openingName(openings, index)}: ${length(start)} from corner ${
        side + 1
      }, ${length(width)} wide`;
    }
    const [from, to] = sidesOf(outline)[index];
    const at = `${length(from.x)} across, ${length(from.y)} down`;
    return kind === 'corner'
      ? `Corner ${index + 1}: ${at}`
      : `Wall ${index + 1}: from ${at}, ${length(distance(from, to))} long`;
  };
  const announced = useRef(draft);
  useEffect(() => {
    if (announced.current !== draft) {
      announced.current = draft;
      onAnnounce(describe() ?? '');
    }
  });

  const startDrag = (
    event: PointerEvent,
    ref: string,
    dragged?: OutlinePart,
  ) => {
    const { outline: before, openings = [] } =
      view.rooms.find(room => room.ref === ref) ?? {};
    const from = plan.current?.toFloor(event);
    if (!before || !from) {
      return;
    }
    /** Of the last move. */
    let lost: Opening[] = [];
    let after = dragged;
    const changeTo = (to: Point, client: Client): Change => {
      const by = { x: to.x - from.x, y: to.y - from.y };
      if (!dragged) {
        const move = client.shiftKey
          ? { x: round(by.x), y: round(by.y) }
          : snapMove(before, by, targetsFor(ref));
        return (base, old) => movePlace(base, old, ref, move);
      }
      const { kind, index } = dragged;
      if (kind === 'opening') {
        const next = slideOpening(openings[index], before, by, at =>
          client.shiftKey ? round(at) : toGrid(at, GRID[units ?? 'm']),
        );
        return (base, old) =>
          changePlace(base, old, ref, {
            openings: openings.map((other, i) => (i === index ? next : other)),
          });
      }
      let next: Reshape;
      if (kind === 'corner') {
        const corner = before[index];
        const others = before.filter((_, i) => i !== index);
        next = moveCorner(
          before,
          index,
          snap({ x: corner.x + by.x, y: corner.y + by.y }, client, ref, others),
        );
      } else {
        const wall = sidesOf(before)[index];
        const others = before.filter(corner => !wall.includes(corner));
        const targets = client.shiftKey ? undefined : targetsFor(ref, others);
        next = moveSide(before, index, snapSide(before, index, by, targets));
      }
      lost = getLost(data, draft, ref, next);
      after = partAfter(dragged, before.length, next);
      return (base, old) => reshapePlace(base, old, ref, next);
    };
    let last: Change | undefined;
    pointer.start(event, {
      move: client => {
        const to = plan.current?.toFloor(client);
        if (to) {
          select(ref, dragged);
          last = changeTo(to, client);
          onPreview(last(data, draft));
        }
      },
      end: isDone => {
        onPreview(undefined);
        if (isDone && last) {
          // Corners may have been added or have become one.
          setPart(after);
          onChange(last, { ref, openings: lost });
        }
      },
    });
  };

  const finish = (shape: Drawing, corners: Point[]) => {
    const problem = checkOutline(corners);
    if (problem) {
      onDraw({
        ...shape,
        corners: shape.kind === 'rectangle' ? [] : corners,
        next: undefined,
        problem,
      });
    } else {
      onDraw(undefined);
      select(shape.ref);
      reshape(shape.ref, { outline: corners });
    }
  };
  const pointAt = (client: Client, shape: Drawing) => {
    const at = plan.current?.toFloor(client);
    return at && snap(at, client, shape.ref, shape.corners);
  };
  const addPoint = (shape: Drawing, at: Point) => {
    const last = shape.corners.at(-1);
    if (!last || last.x !== at.x || last.y !== at.y) {
      onDraw({
        ...shape,
        corners: [...shape.corners, at],
        next: undefined,
        problem: undefined,
      });
      onAnnounce(
        `Corner ${shape.corners.length + 1}: ${formatLength(
          at.x,
          units,
        )} across, ${formatLength(at.y, units)} down`,
      );
    }
  };
  const draw = {
    down: (event: PointerEvent) => {
      const start = drawing?.kind === 'rectangle' && pointAt(event, drawing);
      if (!start) {
        return;
      }
      const shape: Drawing = {
        ref: drawing.ref,
        kind: 'rectangle',
        corners: [start],
      };
      let end: Point | undefined;
      pointer.start(event, {
        move: client => {
          end = pointAt(client, shape) ?? end;
          onDraw({ ...shape, next: end });
        },
        end: isDone => {
          if (isDone && end) {
            finish(shape, rectangleOf(start, end));
          } else {
            onDraw({ ...shape, corners: [] });
          }
        },
      });
    },
    move: (event: PointerEvent) => {
      if (drawing?.kind === 'corners' && drawing.corners.length) {
        onDraw({ ...drawing, next: pointAt(event, drawing) });
      }
    },
    click: (event: MouseEvent) => {
      const at = drawing?.kind === 'corners' && pointAt(event, drawing);
      if (!at) {
        return;
      }
      const { corners } = drawing;
      const [first] = corners;
      const floor = plan.current!.toFloor(event)!;
      const isOnFirst =
        first && distance(floor, first) <= SNAP_REACH / plan.current!.scale;
      if (isOnFirst && corners.length > 1) {
        finish(drawing, corners);
      } else {
        addPoint(drawing, at);
      }
    },
  };

  /** To the right of all that is drawn. */
  const getFreeCorner = (): Point => {
    const taken = getBounds(...view.rooms.map(room => room.outline ?? []));
    return taken
      ? { x: tidy(taken.x + taken.width), y: taken.y }
      : { x: 0, y: 0 };
  };

  const drawnTitle = view.rooms.find(({ ref }) => ref === drawing?.ref)?.title;
  const drawn = drawing ? getDrawnOutline(drawing) : [];

  const renderDrawing = (shape: Drawing) => (
    <Flex
      direction="column"
      gap="2"
      align="start"
      role="group"
      aria-label={`Drawing ${drawnTitle}`}
      {...panelProps}
    >
      <Text as="h3" weight="bold">
        Drawing {drawnTitle}
      </Text>
      <Text as="p">
        {shape.kind === 'rectangle'
          ? 'Drag from one corner to the opposite one.'
          : 'Click each corner, going round the room, and then the first one again.'}{' '}
        It snaps to other rooms and a grid, unless you hold Shift. Or type the
        numbers here.
      </Text>
      {shape.kind === 'rectangle' ? (
        <RectangleForm
          units={units}
          free={getFreeCorner()}
          onDraw={(from, to) => finish(shape, rectangleOf(from, to))}
        />
      ) : (
        <CornerForm
          key={shape.corners.length}
          units={units}
          from={shape.corners.at(-1) ?? getFreeCorner()}
          onAdd={corner => {
            // The fields for the next one are new.
            focusPanel();
            addPoint(shape, corner);
          }}
        />
      )}
      {drawn.length > 2 && <Text as="p">Area: {formatArea(drawn, units)}</Text>}
      {shape.problem && (
        <Alert
          status="warning"
          icon
          role="alert"
          title="This can't be a room yet"
          description={shape.problem}
        />
      )}
      <Flex gap="2" style={{ flexWrap: 'wrap' }}>
        {shape.kind === 'corners' && (
          <>
            <Button size="small" onPress={() => finish(shape, shape.corners)}>
              Finish
            </Button>
            <Button
              size="small"
              variant="secondary"
              isDisabled={!shape.corners.length}
              onPress={() =>
                onDraw({
                  ...shape,
                  corners: shape.corners.slice(0, -1),
                  next: undefined,
                  problem: undefined,
                })
              }
            >
              Remove last corner
            </Button>
          </>
        )}
        <Button
          size="small"
          variant="secondary"
          onPress={() => onDraw(undefined)}
        >
          Stop drawing
        </Button>
      </Flex>
    </Flex>
  );

  const renderOpening = (
    room: EditorView['rooms'][number],
    corners: Point[],
    openings: Opening[],
    index: number,
  ) => {
    const name = openingName(openings, index);
    const { side, start, width } = locateOpening(openings[index], corners);
    const put = (at: number, size: number) =>
      setOpenings(
        room.ref,
        openings.map((other, i) =>
          i === index
            ? { ...other, ...openingAt(corners, side, at, size) }
            : other,
        ),
      );
    return (
      <Flex
        key={name}
        direction="column"
        gap="2"
        align="start"
        role="group"
        aria-label={`${name} of ${room.title}`}
        {...panelProps}
      >
        <Text as="h4" weight="bold">
          {name}, on wall {side + 1}
        </Text>
        <Grid.Root columns="2" gap="3">
          <Field
            label={withUnits(`From corner ${side + 1}`)}
            value={start}
            minValue={0}
            onChange={(at = start) => put(at, width)}
          />
          <Field
            label={withUnits(
              openings[index].type === 'door' ? 'Door width' : 'Window width',
            )}
            value={width}
            minValue={0.01}
            onChange={(size = width) => put(start, size)}
          />
        </Grid.Root>
        <Button
          size="small"
          variant="secondary"
          onPress={() => takeAwayOpening(room.ref, openings, index)}
        >
          Remove {openings[index].type}
        </Button>
      </Flex>
    );
  };

  const renderPart = (
    room: EditorView['rooms'][number],
    corners: Point[],
    { kind, index }: OutlinePart,
  ) => {
    const { openings = [] } = room;
    if (kind === 'opening') {
      return renderOpening(room, corners, openings, index);
    }
    const name = `${kind === 'corner' ? 'Corner' : 'Wall'} ${index + 1}`;
    const corner = corners[index];
    const [from, to] = sidesOf(corners)[index];
    return (
      <Flex
        key={name}
        direction="column"
        gap="2"
        align="start"
        role="group"
        aria-label={`${name} of ${room.title}`}
        {...panelProps}
      >
        <Text as="h4" weight="bold">
          {name}
        </Text>
        {kind === 'corner' ? (
          <>
            <Grid.Root columns="2" gap="3">
              {(['x', 'y'] as const).map(axis => (
                <Field
                  key={axis}
                  label={withUnits(axis === 'x' ? 'Across' : 'Down')}
                  value={corner[axis]}
                  onChange={(value = corner[axis]) =>
                    reshape(
                      room.ref,
                      moveCorner(corners, index, { ...corner, [axis]: value }),
                    )
                  }
                />
              ))}
            </Grid.Root>
            <Button
              size="small"
              variant="secondary"
              isDisabled={corners.length <= 3}
              onPress={() => takeAwayCorner(room.ref, corners, index)}
            >
              Remove corner
            </Button>
          </>
        ) : (
          <>
            <Field
              label={withUnits('Length')}
              value={distance(from, to)}
              minValue={0.01}
              onChange={(length = distance(from, to)) =>
                reshape(room.ref, setLength(corners, index, length))
              }
            />
            {/* How far out it is. One that is slanted has its corners for that. */}
            {(['x', 'y'] as const)
              .filter(axis => from[axis] === to[axis])
              .map(axis => (
                <Field
                  key={axis}
                  label={withUnits(axis === 'x' ? 'Across' : 'Down')}
                  value={from[axis]}
                  onChange={(value = from[axis]) =>
                    reshape(
                      room.ref,
                      moveSide(corners, index, {
                        x: 0,
                        y: 0,
                        [axis]: value - from[axis],
                      }),
                    )
                  }
                />
              ))}
            <Button
              size="small"
              variant="secondary"
              onPress={() => {
                setPart({ kind: 'corner', index: index + 1 });
                focusPanel();
                reshape(room.ref, addCorner(corners, index));
              }}
            >
              Add a corner in the middle
            </Button>
            {!room.isOutdoor && (
              <Flex gap="2">
                {(['door', 'window'] as const).map(type => (
                  <Button
                    key={type}
                    size="small"
                    variant="secondary"
                    onPress={() => {
                      const width = WIDTHS[units ?? 'm'][type];
                      setPart({ kind: 'opening', index: openings.length });
                      focusPanel();
                      setOpenings(room.ref, [
                        ...openings,
                        addOpening(openings, corners, index, { type, width }),
                      ]);
                    }}
                  >
                    Add a {type}
                  </Button>
                ))}
              </Flex>
            )}
          </>
        )}
      </Flex>
    );
  };

  const renderOutline = (
    room: EditorView['rooms'][number],
    corners: Point[],
  ) => {
    const { x, y, width, depth } = getBounds(corners)!;
    return (
      <>
        <Text as="p">Area: {formatArea(corners, units)}</Text>
        <Grid.Root columns="2" gap="3">
          <Field
            label={withUnits('From the left')}
            value={x}
            onChange={(to = x) => moveBy(room.ref, { x: to - x, y: 0 })}
          />
          <Field
            label={withUnits('From the top')}
            value={y}
            onChange={(to = y) => moveBy(room.ref, { x: 0, y: to - y })}
          />
          {isRectangle(corners) && (
            <>
              <Field
                label={withUnits('Width')}
                value={width}
                minValue={0.01}
                onChange={(to = width) =>
                  reshape(room.ref, resizeRectangle(corners, { width: to }))
                }
              />
              <Field
                label={withUnits('Depth')}
                value={depth}
                minValue={0.01}
                onChange={(to = depth) =>
                  reshape(room.ref, resizeRectangle(corners, { depth: to }))
                }
              />
            </>
          )}
          {!room.isOutdoor && (
            <Field
              label={withUnits('Height')}
              value={room.height}
              onChange={height =>
                onChange((from, before) =>
                  changePlace(from, before, room.ref, { height }),
                )
              }
            />
          )}
        </Grid.Root>
        {!room.isOutdoor && (
          <Text as="p" variant="body-small" color="secondary">
            Leave the height empty if it is that of the floor.
          </Text>
        )}
        {currentPart ? (
          renderPart(room, corners, currentPart)
        ) : (
          <Text as="p" variant="body-small" color="secondary">
            Drag it, or its walls and corners. Select a wall or corner to type
            exact numbers, and to add or remove corners
            {room.isOutdoor ? '' : ', doors and windows'}.
          </Text>
        )}
        <Button
          size="small"
          variant="secondary"
          onPress={() => takeOff(room.ref)}
        >
          Take off the plan
        </Button>
        <Text as="p" variant="body-small" color="secondary">
          On the plan, arrow keys move what is selected, and further with Shift.
          Delete removes it.
        </Text>
      </>
    );
  };

  const renderUndrawn = ({ ref, title }: EditorView['rooms'][number]) => {
    if (!canDraw(ref)) {
      return (
        <Text as="p" color="secondary">
          {title} can't be drawn, as it is on no floor. Give it a{' '}
          <code>floor</code> of this building in its YAML first.
        </Text>
      );
    }
    const start = (kind: Drawing['kind']) => () =>
      onDraw({ ref, kind, corners: [] });
    return (
      <Flex gap="2" style={{ flexWrap: 'wrap' }}>
        <Button size="small" onPress={start('rectangle')}>
          Draw a rectangle
        </Button>
        <Button size="small" variant="secondary" onPress={start('corners')}>
          Draw by corners
        </Button>
      </Flex>
    );
  };

  return (
    // It only listens for the keys of the buttons in it.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div ref={root} onKeyDownCapture={onKeyDown}>
      <Grid.Root columns={{ initial: '1', md: '3' }} gap="4">
        <Grid.Item colSpan={{ initial: '1', md: '2' }}>
          <OutlinePlan
            positionRef={plan}
            label={label}
            view={view}
            bounds={bounds}
            units={units}
            items={items}
            selected={selected}
            part={currentPart}
            drawing={drawing}
            onSelect={(ref, next) => {
              if (!pointer.hasJustDragged.current) {
                select(ref, next);
              }
            }}
            onDrag={startDrag}
            onDraw={draw}
          />
        </Grid.Item>
        <Grid.Item>
          <Flex direction="column" gap="4">
            {notices}
            {drawing && renderDrawing(drawing)}
            {!drawing && current && (
              <Flex
                key={current.ref}
                direction="column"
                gap="3"
                align="start"
                role="group"
                aria-label={current.title}
                {...panelProps}
              >
                <Text as="h3" weight="bold">
                  {current.title}
                </Text>
                {outline
                  ? renderOutline(current, outline)
                  : renderUndrawn(current)}
              </Flex>
            )}
            {!drawing && (
              <ul
                aria-label={`Places in ${label}`}
                style={{ listStyle: 'none', margin: 0, padding: 0 }}
              >
                {view.rooms.map(room => (
                  <li key={room.ref}>
                    <Flex align="center" gap="2">
                      <Button
                        size="small"
                        variant={
                          room.ref === selected ? 'secondary' : 'tertiary'
                        }
                        aria-pressed={room.ref === selected}
                        onPress={() => select(room.ref)}
                      >
                        {room.title}
                      </Button>
                      <Text variant="body-small" color="secondary">
                        {room.outline
                          ? formatArea(room.outline, units)
                          : 'Not drawn'}
                      </Text>
                    </Flex>
                  </li>
                ))}
              </ul>
            )}
          </Flex>
        </Grid.Item>
      </Grid.Root>
    </div>
  );
}
