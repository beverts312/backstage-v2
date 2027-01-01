import { configApiRef, useApi } from '@backstage/frontend-plugin-api';
import { Alert, Container, Flex, Skeleton, Text } from '@backstage/ui';
import { Location } from '@beverts312/backstage-plugin-maps-common';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import useAsync from 'react-use/esm/useAsync';
import { mapsApiRef } from '../api';
import { Choice } from './Choice';
import { LocationList, PRECISIONS } from './LocationList';
import { MapFrame } from './MapFrame';
import { MapAlert } from './MapAlert';
import { groupByPosition } from './markers';
import { Selection } from './Selection';

const TYPES = { all: 'All', building: 'Places', person: 'People' };
const FOUND = { any: 'Any', ...PRECISIONS, none: 'Not found' };

/** The choice in the URL, or the first option if it has none. */
function useChoice<T extends string>(name: string, options: Record<T, string>) {
  const [params, setParams] = useSearchParams();
  const [first] = Object.keys(options) as T[];
  const value = params.get(name) as T;
  const choose = (next: T) =>
    setParams(
      now => {
        const changed = new URLSearchParams(now);
        if (next === first) {
          changed.delete(name);
        } else {
          changed.set(name, next);
        }
        return changed;
      },
      { replace: true },
    );
  return [Object.hasOwn(options, value) ? value : first, choose] as const;
}

function MapWithList({ locations }: { locations: Location[] }) {
  const isSetUp = useApi(configApiRef).has('maps.javascript.mapId');
  const [hasFailed, setHasFailed] = useState(false);
  const hasMap = isSetUp && !hasFailed;
  const [type, setType] = useChoice('type', TYPES);
  const [found, setFound] = useChoice('precision', FOUND);
  const [selected, setSelected] = useState<{ id: string; zoomTo?: number }>();

  const shown = useMemo(
    () =>
      locations.filter(
        location =>
          (type === 'all' || location.type === type) &&
          (found === 'any' ||
            (location.position?.precision ?? 'none') === found),
      ),
    [locations, type, found],
  );
  const groups = useMemo(() => groupByPosition(shown), [shown]);
  const selection = groups.find(({ id }) => id === selected?.id);

  const show = (location: Location) => {
    const group = groups.find(each => each.locations.includes(location));
    if (group) {
      setSelected(now => ({ id: group.id, zoomTo: (now?.zoomTo ?? 0) + 1 }));
    }
  };

  return (
    <Flex direction="column" gap="4">
      <Flex gap="4" style={{ flexWrap: 'wrap' }}>
        <Choice
          label="Show"
          options={TYPES}
          selected={type}
          onChange={setType}
        />
        <Choice
          label="Found"
          options={FOUND}
          selected={found}
          onChange={setFound}
        />
      </Flex>
      <MapAlert isSetUp={isSetUp} hasFailed={hasFailed} />
      <Flex gap="4" align="start" style={{ flexWrap: 'wrap' }}>
        {hasMap && (
          <div style={{ flex: '2 1 20rem', minWidth: 0, height: '65vh' }}>
            <MapFrame
              groups={groups}
              selected={selection?.id}
              zoomTo={selected?.zoomTo}
              onSelect={id => setSelected(now => ({ ...now, id }))}
              onFailed={() => setHasFailed(true)}
            />
          </div>
        )}
        <Flex
          direction="column"
          gap="4"
          style={{ flex: '1 1 18rem', minWidth: 0 }}
        >
          {selection && (
            <Selection
              id={selection.id}
              title={selection.label}
              onClose={() => setSelected(undefined)}
            >
              <LocationList
                label={selection.label}
                locations={selection.locations}
              />
            </Selection>
          )}
          <Text as="p" color="secondary" role="status">
            {shown.length === 0
              ? 'Nothing to show'
              : `${groups.reduce(
                  (sum, group) => sum + group.locations.length,
                  0,
                )} of ${shown.length} found`}
          </Text>
          <LocationList
            label="Places and people"
            locations={shown}
            onShow={hasMap ? show : undefined}
          />
          {!hasMap && groups.length > 0 && (
            // Google's terms want this where what it found is shown without its map.
            <Text variant="body-small" color="secondary" translate="no">
              Google Maps
            </Text>
          )}
        </Flex>
      </Flex>
    </Flex>
  );
}

/** Every building and person that the user may see, on one map and in a list. */
export function MapPage() {
  const mapsApi = useApi(mapsApiRef);
  const { value: locations, error } = useAsync(
    () => mapsApi.getLocations(),
    [mapsApi],
  );
  return (
    <Container>
      {error && (
        <Alert
          status="danger"
          icon
          role="alert"
          title="Could not load the places and people"
          description={error.message}
        />
      )}
      {locations && <MapWithList locations={locations} />}
      {!locations && !error && (
        <Skeleton
          width="100%"
          height={400}
          role="status"
          aria-label="Loading the places and people"
        />
      )}
    </Container>
  );
}
