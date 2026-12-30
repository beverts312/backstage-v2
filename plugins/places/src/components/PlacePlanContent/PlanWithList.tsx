import { Alert, Button, Card, CardBody, Flex, Grid, Text } from '@backstage/ui';
import { RiLayoutRightLine } from '@remixicon/react';
import { MouseEvent, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FloorPlan,
  FloorPlanList,
  FloorPlanProps,
  RoomTiles,
} from '../FloorPlan';
import { PlanExtensions } from '../../planExtensions';
import { FullScreenButton } from '../FullScreen';
import { LazyPlan3D } from '../Plan3D/LazyPlan3D';
import { Model3D } from '../Plan3D/model';
import { RoomPanel } from './RoomPanel';
import { Switch } from './Switch';
import { ViewChoice, ViewMode } from './use3d';
import { useItemFilter } from './useItemFilter';
import { useListChoice } from './useListChoice';
import { usePlanLayer } from './usePlanLayer';

/** For plans where selecting a room opens a panel, and not its page. */
export interface RoomSelection {
  /** The ref of the selected room. */
  selected?: string;
  /** Where the link that selects a room goes. */
  hrefOf: (ref: string) => string;
  onClose: () => void;
}

/** The link to a room on the plan, or else in the list. */
function findRoomLink(container: HTMLElement | null, ref: string) {
  const element = [
    ...(container?.querySelectorAll<HTMLElement>('[data-room]') ?? []),
  ].find(candidate => candidate.getAttribute('data-room') === ref);
  return element?.matches('a')
    ? element
    : element?.querySelector<HTMLElement>('a');
}

/** For plans that can also be shown in 3D. */
export interface PlanIn3D {
  model?: Model3D;
  /** Whether there is no 2D plan of it. */
  isOnly3d?: boolean;
  /** Names of what the 3D view doesn't have. */
  leftOut?: string[];
  choice: ViewChoice;
}

const MODES: { id: ViewMode; title: string }[] = [
  { id: '3d', title: '3D' },
  { id: '2d', title: '2D' },
];

/** The rooms that can be drawn on a plan, and the others as tiles below it. */
function PlanOrTiles(
  props: FloorPlanProps & {
    /** To show in place of the 2D plan. */
    in3d?: {
      model: Model3D;
      leftOut: string[];
      onOpenRoom: (ref: string) => void;
      onFail: () => void;
    };
  },
) {
  const { in3d, ...plan } = props;
  const { label, rooms, items = [], highlighted = [], hidden, layer } = plan;
  const unmeasured = rooms.filter(({ outline }) => !outline);
  const isDrawn =
    unmeasured.length < rooms.length || items.some(({ position }) => position);
  if (!isDrawn && (rooms.length || items.length)) {
    return <RoomTiles {...plan} />;
  }
  return (
    <Flex direction="column" gap="4">
      {in3d ? (
        <div>
          <LazyPlan3D
            label={label}
            model={in3d.model}
            rooms={rooms}
            highlighted={highlighted}
            hidden={hidden}
            layer={layer}
            onOpenRoom={in3d.onOpenRoom}
            onFail={in3d.onFail}
          />
          {in3d.leftOut.length > 0 && (
            <Text as="p" variant="body-small" color="secondary">
              Not in 3D, as nobody measured the height:{' '}
              {in3d.leftOut.join(', ')}
            </Text>
          )}
        </div>
      ) : (
        <FloorPlan {...plan} isFilling />
      )}
      {unmeasured.length > 0 && (
        <RoomTiles
          {...plan}
          label={`Not measured in ${label}`}
          rooms={unmeasured}
          // As on the plan, or only in the list.
          items={[]}
          showLegend={false}
        />
      )}
    </Flex>
  );
}

/**
 * A plan, and beside it a list of everything, which can be hidden, or a panel
 * about one room.
 */
export function PlanWithList(
  props: Omit<FloorPlanProps, 'layer' | 'highlighted' | 'hidden'> &
    PlanExtensions &
    PlanIn3D & { selection?: RoomSelection },
) {
  const {
    layers,
    sections,
    selection,
    model,
    isOnly3d,
    leftOut = [],
    choice,
    ...plan
  } = props;
  const is3d = !choice.problem && (isOnly3d || choice.mode === '3d');
  const { layer, controls } = usePlanLayer(layers, plan);
  const filter = useItemFilter(plan);
  const room = plan.rooms.find(({ ref }) => ref === selection?.selected);
  const rooms = selection
    ? plan.rooms.map(other => ({ ...other, href: selection.hrefOf(other.ref) }))
    : plan.rooms;
  const list = useListChoice();
  const hasSide = Boolean(room) || list.isShown;
  const highlighted = useMemo(() => (room ? [room.ref] : []), [room]);

  // Focus follows a room being opened or closed, but not what the page opens
  // with.
  const container = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const listButton = useRef<HTMLButtonElement>(null);
  const current = room?.ref;
  const last = useRef(current);
  useEffect(() => {
    const previous = last.current;
    last.current = current;
    if (previous === current) {
      return;
    }
    if (current) {
      panel.current?.focus();
    } else if (previous) {
      // The 3D view has no links, so there may be none while the list is hidden.
      (
        findRoomLink(container.current, previous) ?? listButton.current
      )?.focus();
    }
  }, [current]);

  const navigate = useNavigate();
  /** Goes to the page of a room, as its link only opens the panel. */
  const openRoom = (ref: string) => {
    const page = plan.rooms.find(other => other.ref === ref)?.href;
    if (selection && page) {
      navigate(page);
    }
  };
  // The first click can open the panel and so make the plan smaller, which puts
  // something else under the second.
  const clicked = useRef<string>();
  const isSecondClick = (event: MouseEvent) =>
    event.detail === 2 && clicked.current !== undefined;
  const doubleClick = {
    onClickCapture: (event: MouseEvent) => {
      if (isSecondClick(event)) {
        // Not to where the link under it goes.
        event.preventDefault();
      }
    },
    // The end of a drag doesn't get here.
    onClick: (event: MouseEvent) => {
      if (isSecondClick(event)) {
        openRoom(clicked.current!);
        return;
      }
      const isNewTab = event.metaKey || event.ctrlKey || event.shiftKey;
      clicked.current =
        (!isNewTab &&
          selection &&
          (event.target as Element)
            .closest('[data-room]')
            ?.getAttribute('data-room')) ||
        undefined;
    },
  };

  return (
    <Card>
      <CardBody>
        <Flex
          gap="4"
          justify="between"
          align="start"
          style={{ flexWrap: 'wrap' }}
        >
          {controls ?? <span />}
          <Flex gap="4" align="center" mb="4" style={{ flexWrap: 'wrap' }}>
            {model && !isOnly3d && choice.problem !== 'unsupported' && (
              <Switch
                label="View"
                options={MODES}
                selected={is3d ? '3d' : '2d'}
                onChange={id => choice.choose(id as ViewMode)}
              />
            )}
            {/* A room's panel is in place of the list, and has its own. */}
            {!room && (
              <Button
                ref={listButton}
                variant="secondary"
                iconStart={<RiLayoutRightLine />}
                aria-expanded={list.isShown}
                onPress={list.toggle}
              >
                List
              </Button>
            )}
            <FullScreenButton />
          </Flex>
        </Flex>
        {filter.controls}
        {choice.problem === 'failed' && (
          <Alert
            status="warning"
            icon
            role="alert"
            title="The 3D view stopped working, so this is in 2D"
            mb="4"
          />
        )}
        <div ref={container}>
          <Grid.Root columns={{ initial: '1', md: '3' }} gap="4">
            <Grid.Item colSpan={{ initial: '1', md: hasSide ? '2' : '3' }}>
              {/* The keyboard has the link to the page in the panel. */}
              {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
              <div {...doubleClick}>
                <PlanOrTiles
                  {...plan}
                  rooms={rooms}
                  layer={layer}
                  highlighted={highlighted}
                  hidden={filter.hidden}
                  in3d={
                    model && is3d
                      ? {
                          model,
                          leftOut,
                          onOpenRoom: openRoom,
                          onFail: choice.onFail,
                        }
                      : undefined
                  }
                />
              </div>
              {model && choice.problem === 'unsupported' && (
                <Text as="p" variant="body-small" color="secondary">
                  This is in 2D, as this browser can't show 3D.
                </Text>
              )}
            </Grid.Item>
            {hasSide && (
              <Grid.Item>
                {room && selection ? (
                  <RoomPanel
                    ref={panel}
                    room={room}
                    hidden={filter.hidden}
                    layer={layer}
                    sections={sections}
                    onClose={selection.onClose}
                  />
                ) : (
                  <FloorPlanList
                    {...plan}
                    rooms={rooms}
                    hidden={filter.hidden}
                    layer={layer}
                    label={`Everything in ${plan.label}`}
                  />
                )}
              </Grid.Item>
            )}
          </Grid.Root>
        </div>
      </CardBody>
    </Card>
  );
}
