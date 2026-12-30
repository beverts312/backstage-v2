import { Button, Grid } from '@backstage/ui';
import { PlaceUnits, Point } from '@beverts312/backstage-plugin-places-common';
import { useState } from 'react';
import { Field } from './ItemPanel';

const SIZE: Record<PlaceUnits, number> = { m: 3, ft: 10 };

/** Draws a rectangle by its numbers, without a pointer. */
export function RectangleForm(props: {
  units?: PlaceUnits;
  /** Where there is space for its top left corner. */
  free: Point;
  onDraw: (from: Point, to: Point) => void;
}) {
  const { units, free, onDraw } = props;
  const size = SIZE[units ?? 'm'];
  const [box, setBox] = useState({ ...free, width: size, depth: size });
  const field = (label: string, key: keyof typeof box, minValue?: number) => (
    <Field
      label={units ? `${label} (${units})` : label}
      value={box[key]}
      minValue={minValue}
      onChange={(value = box[key]) =>
        setBox(before => ({ ...before, [key]: value }))
      }
    />
  );
  return (
    <>
      <Grid.Root columns="2" gap="3">
        {field('From the left', 'x')}
        {field('From the top', 'y')}
        {field('Width', 'width', 0.01)}
        {field('Depth', 'depth', 0.01)}
      </Grid.Root>
      <Button
        size="small"
        onPress={() =>
          onDraw(box, { x: box.x + box.width, y: box.y + box.depth })
        }
      >
        Draw it
      </Button>
    </>
  );
}

/** Adds a corner by its numbers. */
export function CornerForm(props: {
  units?: PlaceUnits;
  /** The corner before, or where there is space for the first. */
  from: Point;
  onAdd: (corner: Point) => void;
}) {
  const { units, from, onAdd } = props;
  const [corner, setCorner] = useState<Point>(from);
  return (
    <>
      <Grid.Root columns="2" gap="3">
        {(['x', 'y'] as const).map(axis => {
          const label = axis === 'x' ? 'Across' : 'Down';
          return (
            <Field
              key={axis}
              label={units ? `${label} (${units})` : label}
              value={corner[axis]}
              onChange={(value = corner[axis]) =>
                setCorner(before => ({ ...before, [axis]: value }))
              }
            />
          );
        })}
      </Grid.Root>
      <Button size="small" variant="secondary" onPress={() => onAdd(corner)}>
        Add corner
      </Button>
    </>
  );
}
