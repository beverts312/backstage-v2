import { Alert, Button, Flex, Grid, Text } from '@backstage/ui';
import {
  PlaceUnits,
  getFloorElevations,
} from '@beverts312/backstage-plugin-places-common';
import { ReactNode, useState } from 'react';
import { Switch } from '../PlacePlanContent/Switch';
import {
  Draft,
  EditorData,
  changeFloor,
  changeUnits,
  convertLength,
  getFloors,
  getUnits,
  hasMeasurements,
} from './draft';
import { Field } from './ItemPanel';
import { formatLength } from './OutlinePlan';

const UNITS = [
  { id: 'm', title: 'Meters' },
  { id: 'ft', title: 'Feet' },
];
/** A length to explain with. */
const EXAMPLE = 10;

/** The units of a building, and how high its floors are. */
export function BuildingForm(props: {
  data: EditorData;
  draft: Draft;
  notices: ReactNode;
  onChange: (change: (data: EditorData, draft: Draft) => Draft) => void;
}) {
  const { data, draft, notices, onChange } = props;
  const units = getUnits(data, draft) ?? 'm';
  /** What was chosen, until it is said what that means for the numbers. */
  const [chosen, setChosen] = useState<PlaceUnits>();
  const asked = chosen === units ? undefined : chosen;
  const floors = getFloors(data, draft);
  const elevations = getFloorElevations(floors);

  const setUnits = (next: PlaceUnits, isConverted: boolean) => {
    setChosen(undefined);
    onChange((from, before) => changeUnits(from, before, next, isConverted));
  };
  const example = formatLength(EXAMPLE, units);

  return (
    <Flex direction="column" gap="4">
      {notices}
      <Flex direction="column" gap="2" align="start">
        <Text as="h3" weight="bold">
          Units
        </Text>
        <Switch
          label="Units"
          options={UNITS}
          selected={asked ?? units}
          onChange={id => {
            const next: PlaceUnits = id === 'ft' ? 'ft' : 'm';
            if (hasMeasurements(data, draft)) {
              setChosen(next);
            } else if (next !== units) {
              setUnits(next, false);
            }
          }}
        />
        {asked && (
          <Alert
            status="info"
            icon
            role="alert"
            title="What about the numbers that are there?"
            description={`Convert them if they are right, so that ${example} becomes ${formatLength(
              convertLength(EXAMPLE, units, asked),
              asked,
            )}. Keep them if only the unit was wrong, so that ${example} becomes ${formatLength(
              EXAMPLE,
              asked,
            )}. It is for the whole building.`}
            customActions={
              <Flex gap="2" style={{ flexWrap: 'wrap' }}>
                <Button size="small" onPress={() => setUnits(asked, true)}>
                  Convert the numbers
                </Button>
                <Button
                  size="small"
                  variant="secondary"
                  onPress={() => setUnits(asked, false)}
                >
                  Keep the numbers
                </Button>
                <Button
                  size="small"
                  variant="secondary"
                  onPress={() => setChosen(undefined)}
                >
                  Don't change
                </Button>
              </Flex>
            }
          />
        )}
      </Flex>
      <Text as="p" color="secondary">
        A floor with a height and a room on its plan can be shown in 3D. The
        height is from the floor to the ceiling. The elevation is how high the
        floor is above the zero height of the building. Without one, it is right
        on top of the floor below.
      </Text>
      {/* From top to bottom, as they are in the building. */}
      {[...floors].reverse().map(({ id, title, height, elevation }) => {
        const actual = elevations.get(id);
        return (
          <Flex
            key={id}
            direction="column"
            gap="2"
            role="group"
            aria-label={title}
          >
            <Text as="h3" weight="bold">
              {title}
            </Text>
            <Grid.Root columns={{ initial: '1', sm: '2', md: '4' }} gap="3">
              <Field
                label={`Height (${units})`}
                value={height}
                onChange={next =>
                  onChange((from, before) =>
                    changeFloor(from, before, id, { height: next }),
                  )
                }
              />
              <Field
                label={`Elevation (${units})`}
                value={elevation}
                onChange={next =>
                  onChange((from, before) =>
                    changeFloor(from, before, id, { elevation: next }),
                  )
                }
              />
            </Grid.Root>
            {elevation === undefined && (
              <Text variant="body-small" color="secondary">
                {actual === undefined
                  ? 'Its elevation is not known, as a floor below has no height.'
                  : `Its elevation is ${formatLength(
                      actual,
                      units,
                    )} unless you set one.`}
              </Text>
            )}
          </Flex>
        );
      })}
    </Flex>
  );
}
