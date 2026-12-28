import { Alert, Flex, Text } from '@backstage/ui';
import {
  PlanLayer,
  PlanLayerData,
} from '@beverts312/backstage-plugin-places-react';
import { useState } from 'react';
import { FloorPlanItem, FloorPlanProps } from '../FloorPlan';
import { Switch } from './Switch';
import { useUrlState } from './useUrlState';

const NONE = 'none';
const NO_ITEMS: FloorPlanItem[] = [];

/** The same array for as long as it has the same things in it. */
function useSameList<T>(list: T[]): T[] {
  const [kept, setKept] = useState(list);
  if (
    kept === list ||
    (kept.length === list.length && kept.every((entry, i) => entry === list[i]))
  ) {
    return kept;
  }
  setKept(list);
  return list;
}

/**
 * The data of the layer in the URL, and the switch for it. The layer runs in
 * the controls and not around the plan, so that it can load, change and fail
 * without the plan losing its zoom or focus.
 */
export function usePlanLayer(
  layers: PlanLayer[],
  plan: Pick<FloorPlanProps, 'rooms' | 'items'>,
) {
  const url = useUrlState();
  const id = url.get('layer');
  const [data, setData] = useState<PlanLayerData>();
  const rooms = useSameList(plan.rooms);
  const items = useSameList(plan.items ?? NO_ITEMS);
  if (!layers.length) {
    return {};
  }

  const selected = layers.find(layer => layer.id === id);
  const controls = (
    <Flex direction="column" gap="2" mb="4">
      <Switch
        label="Layer"
        options={[{ id: NONE, title: 'None' }, ...layers]}
        selected={selected?.id ?? NONE}
        onChange={next =>
          url.replace({ layer: next === NONE ? undefined : next })
        }
      />
      {selected && (
        <selected.Reporter
          key={selected.id}
          rooms={rooms}
          items={items}
          onChange={setData}
        />
      )}
      {selected && data?.error && (
        <Alert
          status="danger"
          icon
          role="alert"
          title={`Could not load ${selected.title}`}
          description={data.error.message}
        />
      )}
      {selected && data?.isLoading && (
        <Text variant="body-small" color="secondary" role="status">
          Loading {selected.title}
        </Text>
      )}
    </Flex>
  );
  return { layer: selected && data, controls };
}
