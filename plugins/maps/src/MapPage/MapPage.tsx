import { configApiRef, useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Container,
  Flex,
  Skeleton,
  Text,
} from '@backstage/ui';
import { Location } from '@beverts312/backstage-plugin-maps-common';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import useAsync from 'react-use/esm/useAsync';
import { mapsApiRef } from '../api';
import { Choice } from './Choice';
import { LocationList, PRECISIONS } from './LocationList';
import { MapFrame } from './MapFrame';
import { groupByPosition, MarkerGroup } from './markers';

const TYPES = { all: 'All', building: 'Places', contact: 'Contacts' };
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

/** What is at the marker that was chosen. Takes the focus, as it opens from the map. */
function Selection(props: { group: MarkerGroup; onClose: () => void }) {
  const { group, onClose } = props;
  const ref = useRef<HTMLDivElement>(null);
  const openedFrom = useRef<Element | null>(null);
  useEffect(() => {
    openedFrom.current = document.activeElement;
    ref.current?.focus();
    ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [group.id]);
  const close = () => {
    onClose();
    (openedFrom.current as HTMLElement | null)?.focus?.();
  };
  return (
    <div ref={ref} tabIndex={-1} role="region" aria-label="Chosen on the map">
      <Card>
        <CardHeader>
          <Flex justify="between" align="center" gap="3">
            <Text as="h2" variant="title-x-small">
              {group.label}
            </Text>
            <Button variant="secondary" size="small" onPress={close}>
              Close
            </Button>
          </Flex>
        </CardHeader>
        <CardBody>
          <LocationList label={group.label} locations={group.locations} />
        </CardBody>
      </Card>
    </div>
  );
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
      {hasFailed && (
        <Alert
          status="warning"
          icon
          role="alert"
          title="Could not load the map from Google"
          description="Everything is still in the list."
        />
      )}
      {!isSetUp && (
        <Alert
          status="info"
          icon
          title="The map isn't set up"
          description="It needs a key and a map ID from Google, under maps.javascript in the config."
        />
      )}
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
              group={selection}
              onClose={() => setSelected(undefined)}
            />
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
            label="Places and contacts"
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

/** Every building and contact that the user may see, on one map and in a list. */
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
          title="Could not load the places and contacts"
          description={error.message}
        />
      )}
      {locations && <MapWithList locations={locations} />}
      {!locations && !error && (
        <Skeleton
          width="100%"
          height={400}
          role="status"
          aria-label="Loading the places and contacts"
        />
      )}
    </Container>
  );
}
