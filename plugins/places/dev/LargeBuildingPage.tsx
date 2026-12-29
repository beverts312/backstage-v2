import { Container } from '@backstage/ui';
import { PlanLayerData } from '@beverts312/backstage-plugin-places-react';
import { FloorPlanRoom } from '../src';
import { LazyPlan3D } from '../src/components/Plan3D/LazyPlan3D';
import { Model3D } from '../src/components/Plan3D/model';

const highlighted: string[] = [];
const TYPES = ['hue-light', 'sensor', 'printer', 'server', 'furniture'];

const rooms = Array.from({ length: 50 }, (_, i): FloorPlanRoom => {
  const [x, y] = [(i % 5) * 5, Math.floor((i % 25) / 5) * 6];
  return {
    ref: `place:default/room-${i + 1}`,
    title: `Room ${i + 1}`,
    outline: [
      { x, y },
      { x: x + 5, y },
      { x: x + 5, y: y + 6 },
      { x, y: y + 6 },
    ],
    openings: [
      {
        type: 'door',
        from: { x: x + 5, y: y + 2 },
        to: { x: x + 5, y: y + 3 },
      },
      { type: 'window', from: { x: x + 1, y }, to: { x: x + 4, y } },
    ],
    items: Array.from({ length: 10 }, (__, j) => ({
      ref: `resource:default/thing-${i + 1}-${j + 1}`,
      title: `Thing ${j + 1}`,
      type: TYPES[j % TYPES.length],
      position: { x: 0.8 + (j % 4), y: 1 + Math.floor(j / 4) * 2, z: j % 3 },
      size: j % 5 === 4 ? { width: 1, depth: 0.6 } : undefined,
    })),
  };
});

const model: Model3D = {
  units: 'm',
  floors: [0, 1].map(floor => ({
    elevation: floor * 3,
    height: 2.7,
    rooms: rooms.slice(floor * 25, (floor + 1) * 25),
  })),
};

const layer: PlanLayerData = {
  rooms: Object.fromEntries(
    rooms.map(({ ref }, i) => [
      ref,
      { value: `${i} %`, description: `${i} %`, level: i / 49 },
    ]),
  ),
  items: Object.fromEntries(
    rooms.flatMap(({ items = [] }) =>
      items.map(({ ref }, i) => [
        ref,
        { value: `${i}`, description: `${i}`, level: i / 9 },
      ]),
    ),
  ),
  scale: { colors: 'sequential', from: '0', to: '1' },
};

/** Two floors with 50 rooms and 500 things in all, to see that 3D is fast. */
export function LargeBuildingPage() {
  return (
    <Container my="6">
      <LazyPlan3D
        label="Large building"
        model={model}
        rooms={rooms}
        highlighted={highlighted}
        layer={layer}
        onFail={() => {
          throw new Error('Could not show 3D');
        }}
      />
    </Container>
  );
}
