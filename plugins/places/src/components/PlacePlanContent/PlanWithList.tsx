import { Card, CardBody, Flex, Grid } from '@backstage/ui';
import {
  PlanLayer,
  RoomSection,
} from '@beverts312/backstage-plugin-places-react';
import { useEffect, useMemo, useRef } from 'react';
import {
  FloorPlan,
  FloorPlanList,
  FloorPlanProps,
  RoomTiles,
} from '../FloorPlan';
import { RoomPanel } from './RoomPanel';
import { usePlanLayer } from './usePlanLayer';

/** What other plugins add to the plan. */
export interface PlanExtensions {
  layers: PlanLayer[];
  sections: RoomSection[];
}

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

/** The rooms that can be drawn on a plan, and the others as tiles below it. */
function PlanOrTiles(props: FloorPlanProps) {
  const { label, rooms, items = [] } = props;
  const unmeasured = rooms.filter(({ outline }) => !outline);
  const isDrawn =
    unmeasured.length < rooms.length || items.some(({ position }) => position);
  if (!isDrawn && (rooms.length || items.length)) {
    return <RoomTiles {...props} />;
  }
  return (
    <Flex direction="column" gap="4">
      <FloorPlan {...props} />
      {unmeasured.length > 0 && (
        <RoomTiles
          {...props}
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

/** A plan, and beside it a list of everything or a panel about one room. */
export function PlanWithList(
  props: Omit<FloorPlanProps, 'layer' | 'highlighted'> &
    PlanExtensions & { selection?: RoomSelection },
) {
  const { layers, sections, selection, ...plan } = props;
  const { layer, controls } = usePlanLayer(layers, plan);
  const room = plan.rooms.find(({ ref }) => ref === selection?.selected);
  const rooms = selection
    ? plan.rooms.map(other => ({ ...other, href: selection.hrefOf(other.ref) }))
    : plan.rooms;
  const highlighted = useMemo(() => (room ? [room.ref] : []), [room]);

  // Focus follows a room being opened or closed, but not what the page opens
  // with.
  const container = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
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
      findRoomLink(container.current, previous)?.focus();
    }
  }, [current]);

  return (
    <Card>
      <CardBody>
        {controls}
        <div ref={container}>
          <Grid.Root columns={{ initial: '1', md: '3' }} gap="4">
            <Grid.Item colSpan={{ initial: '1', md: '2' }}>
              <PlanOrTiles
                {...plan}
                rooms={rooms}
                layer={layer}
                highlighted={highlighted}
              />
            </Grid.Item>
            <Grid.Item>
              {room && selection ? (
                <RoomPanel
                  ref={panel}
                  room={room}
                  layer={layer}
                  sections={sections}
                  onClose={selection.onClose}
                />
              ) : (
                <FloorPlanList
                  {...plan}
                  rooms={rooms}
                  layer={layer}
                  label={`Everything in ${plan.label}`}
                />
              )}
            </Grid.Item>
          </Grid.Root>
        </div>
      </CardBody>
    </Card>
  );
}
