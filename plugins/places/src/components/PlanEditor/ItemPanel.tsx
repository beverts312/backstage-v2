import { Button, Flex, Grid, NumberField, Text } from '@backstage/ui';
import { PlaceUnits } from '@beverts312/backstage-plugin-places-common';
import { CSSProperties } from 'react';
import { EditorItem, ItemChange } from './draft';
import { round } from './outlines';
import { useIsCoarse } from './useIsCoarse';

const FORMAT = { maximumFractionDigits: 2 };

/** From 0 up to 360, and nothing for 0. */
export const toRotation = (degrees: number) =>
  round(((degrees % 360) + 360) % 360) % 360 || undefined;

/** A number that can be left out. Changes once it is entered. */
export function Field(props: {
  label: string;
  value?: number;
  minValue?: number;
  /** `undefined` if it was cleared. */
  onChange: (value: number | undefined) => void;
}) {
  const { label, value, minValue, onChange } = props;
  const isCoarse = useIsCoarse();
  return (
    <NumberField
      // Phones zoom in on a field with smaller text.
      style={
        isCoarse
          ? ({ '--bui-font-size-3': '1rem' } as CSSProperties)
          : undefined
      }
      label={label}
      value={value ?? NaN}
      minValue={minValue}
      formatOptions={FORMAT}
      onChange={next => {
        // Only leaving the field would otherwise round what has more digits.
        if (value === undefined || round(next) !== round(value)) {
          onChange(Number.isNaN(next) ? undefined : round(next));
        }
      }}
    />
  );
}

/** Where the selected thing is, how big it is, and which way it is turned. */
export function ItemPanel(props: {
  entry: EditorItem;
  units?: PlaceUnits;
  onChange: (change: ItemChange) => void;
  /** To a position from the top left corner of its place. */
  onMove: (position: { x: number; y: number }) => void;
  onPlace: () => void;
}) {
  const { entry, units, onChange, onMove, onPlace } = props;
  const { item, room, placeTitle } = entry;
  const { position, size, rotation } = item;
  const withUnits = (label: string) => (units ? `${label} (${units})` : label);
  const setSize = (field: 'width' | 'depth') => (value: number | undefined) =>
    onChange(
      value === undefined
        ? { size: undefined, rotation: undefined }
        : { size: { width: value, depth: value, ...size, [field]: value } },
    );

  if (room && !room.outline) {
    return (
      <Text as="p" color="secondary">
        {placeTitle} is not measured yet, so nothing in it can be on the plan.
      </Text>
    );
  }
  if (!position) {
    return (
      <Flex direction="column" gap="2" align="start">
        <Text as="p">Drag it onto {placeTitle}, or put it in the middle.</Text>
        <Button size="small" onPress={onPlace}>
          Put on the plan
        </Button>
      </Flex>
    );
  }
  return (
    <Flex direction="column" gap="3" align="start">
      <Grid.Root columns="2" gap="3">
        <Field
          label={withUnits('From the left')}
          value={position.x}
          onChange={(x = position.x) => onMove({ ...position, x })}
        />
        <Field
          label={withUnits('From the top')}
          value={position.y}
          onChange={(y = position.y) => onMove({ ...position, y })}
        />
        <Field
          label={withUnits('Width')}
          value={size?.width}
          minValue={0.01}
          onChange={setSize('width')}
        />
        <Field
          label={withUnits('Depth')}
          value={size?.depth}
          minValue={0.01}
          onChange={setSize('depth')}
        />
        <Field
          label={withUnits('Above the floor')}
          value={position.z}
          minValue={0}
          onChange={z => {
            const { x, y } = position;
            onChange({ position: { x, y, ...(z !== undefined && { z }) } });
          }}
        />
        {size && (
          <Field
            label="Turned (degrees)"
            value={rotation ?? 0}
            onChange={(degrees = 0) =>
              onChange({ rotation: toRotation(degrees) })
            }
          />
        )}
      </Grid.Root>
      <Button
        size="small"
        variant="secondary"
        onPress={() => onChange({ position: undefined, floor: undefined })}
      >
        Take off the plan
      </Button>
      <Text as="p" variant="body-small" color="secondary">
        On the plan, arrow keys move it, and further with Shift.
      </Text>
    </Flex>
  );
}
