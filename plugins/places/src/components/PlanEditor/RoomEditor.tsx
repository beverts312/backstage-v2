import { Alert, Button, Flex, Grid, Text } from '@backstage/ui';
import {
  Bounds,
  Point,
  getBounds,
} from '@beverts312/backstage-plugin-places-common';
import {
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
  getDrawnOutline,
} from './OutlinePlan';
import {
  Reshape,
  SnapTargets,
  addCorner,
  checkOutline,
  distance,
  isRectangle,
  moveCorner,
  moveSide,
  rectangleOf,
  removeCorner,
  resizeRectangle,
  round,
  setLength,
  sidesOf,
  snapMove,
  snapPoint,
  snapSide,
} from './outlines';
import { usePointerDrag } from './usePointerDrag';

/** How near something has to be to snap to it, in pixels. */
const SNAP_REACH = 10;
const GRID = { m: 0.1, ft: 0.5 };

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
  onChange: (change: Change) => void;
}) {
  const { label, data, draft, view, items, bounds, drawing } = props;
  const { notices, onDraw, onPreview, onChange } = props;
  const { units } = data;
  const [selected, setSelected] = useState<string>();
  const [part, setPart] = useState<OutlinePart>();
  const plan = useRef<PlanPosition>(null);
  const pointer = usePointerDrag();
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

  const canDraw = (ref: string) => view.drawable?.includes(ref) ?? false;
  const current = view.rooms.find(({ ref }) => ref === selected);
  const outline = current?.outline;
  // There may be fewer after an undo.
  const currentPart =
    part && outline && part.index < outline.length ? part : undefined;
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

  const reshape = (ref: string, next: Reshape) =>
    onChange((from, before) => reshapePlace(from, before, ref, next));
  const moveBy = (ref: string, by: Point) =>
    onChange((from, before) => movePlace(from, before, ref, by));

  const startDrag = (
    event: PointerEvent,
    ref: string,
    dragged?: OutlinePart,
  ) => {
    const before = view.rooms.find(room => room.ref === ref)?.outline;
    const from = plan.current?.toFloor(event);
    if (!before || !from) {
      return;
    }
    const changeTo = (to: Point, client: Client): Change => {
      const by = { x: to.x - from.x, y: to.y - from.y };
      if (!dragged) {
        const move = client.shiftKey
          ? { x: round(by.x), y: round(by.y) }
          : snapMove(before, by, targetsFor(ref));
        return (base, old) => movePlace(base, old, ref, move);
      }
      const { kind, index } = dragged;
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
          setPart(undefined);
          onChange(last);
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
      const last = corners.at(-1);
      const floor = plan.current!.toFloor(event)!;
      const isOnFirst =
        first && distance(floor, first) <= SNAP_REACH / plan.current!.scale;
      if (isOnFirst && corners.length > 1) {
        finish(drawing, corners);
      } else if (!last || last.x !== at.x || last.y !== at.y) {
        onDraw({
          ...drawing,
          corners: [...corners, at],
          next: undefined,
          problem: undefined,
        });
      }
    },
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
    >
      <Text as="h3" weight="bold">
        Drawing {drawnTitle}
      </Text>
      <Text as="p">
        {shape.kind === 'rectangle'
          ? 'Drag from one corner to the opposite one.'
          : 'Click each corner, going round the room, and then the first one again.'}{' '}
        It snaps to other rooms and a grid, unless you hold Shift. You can type
        exact sizes after.
      </Text>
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

  const renderPart = (
    room: EditorView['rooms'][number],
    corners: Point[],
    { kind, index }: OutlinePart,
  ) => {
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
              onPress={() => {
                setPart(undefined);
                reshape(room.ref, removeCorner(corners, index));
              }}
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
            <Button
              size="small"
              variant="secondary"
              onPress={() => {
                setPart({ kind: 'corner', index: index + 1 });
                reshape(room.ref, addCorner(corners, index));
              }}
            >
              Add a corner in the middle
            </Button>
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
        </Grid.Root>
        {currentPart ? (
          renderPart(room, corners, currentPart)
        ) : (
          <Text as="p" variant="body-small" color="secondary">
            Drag it, or its walls and corners. Select a wall or corner to type
            exact numbers, and to add or remove corners.
          </Text>
        )}
        <Button
          size="small"
          variant="secondary"
          onPress={() => {
            setPart(undefined);
            onChange((from, before) => removeOutline(from, before, room.ref));
          }}
        >
          Take off the plan
        </Button>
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
                      variant={room.ref === selected ? 'secondary' : 'tertiary'}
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
  );
}
