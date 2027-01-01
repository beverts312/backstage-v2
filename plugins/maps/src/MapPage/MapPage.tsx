import { configApiRef, useApi } from '@backstage/frontend-plugin-api';
import { Alert, Button, Container, Flex, Skeleton, Text } from '@backstage/ui';
import {
  LocatedMedia,
  Location,
} from '@beverts312/backstage-plugin-maps-common';
import { RiArrowDownSLine, RiArrowUpSLine } from '@remixicon/react';
import { ReactNode, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import useAsync from 'react-use/esm/useAsync';
import { mapsApiRef } from '../api';
import { Choice } from './Choice';
import { getResult, LocationList, PRECISIONS } from './LocationList';
import { MapFrame } from './MapFrame';
import { MapAlert } from './MapAlert';
import { getAssets, groupByPosition, groupMedia } from './markers';
import { MediaList } from './MediaList';
import { MediaSelection } from './MediaSelection';
import { Selection } from './Selection';

const TYPES = {
  all: 'Places and people',
  building: 'Places',
  person: 'People',
};
/** Only when chosen, so that photos don't bury places and people. */
const TYPES_WITH_MEDIA = { ...TYPES, media: 'Media' };
const FOUND = {
  any: 'Any',
  ...PRECISIONS,
  none: 'Not found',
  failed: "Couldn't look up",
};
const LIST = { hidden: 'Hidden', shown: 'Shown' };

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

/** What was asked for, or that it is still loading, or what went wrong. */
function Loaded<T>(props: {
  /** What it is, for messages. */
  what: string;
  state: { value?: T; error?: Error };
  children: (value: T) => ReactNode;
}) {
  const { what, state, children } = props;
  if (state.error) {
    return (
      <Alert
        status="danger"
        icon
        role="alert"
        title={`Could not load the ${what}`}
        description={state.error.message}
      />
    );
  }
  return state.value === undefined ? (
    <Skeleton
      width="100%"
      height={400}
      role="status"
      aria-label={`Loading the ${what}`}
    />
  ) : (
    <>{children(state.value)}</>
  );
}

const NO_LOCATIONS: Location[] = [];
const NO_MEDIA: LocatedMedia[] = [];

/**
 * Every building and person that the user may see, on one map and in a list, which is collapsed at
 * first. Or the media assets, which are only loaded once someone chooses them.
 */
export function MapPage() {
  const mapsApi = useApi(mapsApiRef);
  const config = useApi(configApiRef);
  const isSetUp = config.has('maps.javascript.mapId');
  const [hasFailed, setHasFailed] = useState(false);
  const types: Record<string, string> = config.getOptionalBoolean(
    'maps.media.enabled',
  )
    ? TYPES_WITH_MEDIA
    : TYPES;
  const [type, setType] = useChoice('type', types);
  const [found, setFound] = useChoice('precision', FOUND);
  const [list, setList] = useChoice('list', LIST);
  const [selected, setSelected] = useState<{
    /** Of a marker, or of all media groups in one. */
    ids: string[];
    zoomTo?: number;
  }>();

  const isMedia = type === 'media';
  // Stays on, to not load them again each time.
  const needsMedia = useRef(false);
  needsMedia.current ||= isMedia;
  const locations = useAsync(() => mapsApi.getLocations(), [mapsApi]);
  const media = useAsync(
    async () => (needsMedia.current ? mapsApi.getMedia() : undefined),
    [mapsApi, needsMedia.current],
  );

  const shown = useMemo(
    () =>
      (locations.value ?? NO_LOCATIONS).filter(
        location =>
          (type === 'all' || location.type === type) &&
          (found === 'any' || getResult(location) === found),
      ),
    [locations.value, type, found],
  );
  const all = locations.value ?? NO_LOCATIONS;
  const failedCount = all.filter(l => getResult(l) === 'failed').length;
  const groups = useMemo(() => groupByPosition(shown), [shown]);
  const selection = groups.find(({ id }) => id === selected?.ids[0]);

  const shownMedia = (isMedia && media.value) || NO_MEDIA;
  const mediaGroups = useMemo(() => groupMedia(shownMedia), [shownMedia]);
  const chosenMedia = useMemo(
    () => getAssets(mediaGroups, selected?.ids),
    [mediaGroups, selected?.ids],
  );

  // One map for all of them, as Google counts and charges for each that loads.
  const hasMap =
    isSetUp && !hasFailed && Boolean(locations.value || media.value);
  // Without the map, the list is all there is.
  const hasList = !hasMap || list === 'shown';
  const hasSelection = isMedia
    ? chosenMedia.length > 0
    : selection !== undefined;
  const isLoaded = (isMedia ? media : locations).value !== undefined;
  // Leaves the space to the map if there is little to show beside it.
  const isNarrow = isLoaded && !hasList && !hasSelection;
  const listToggle = hasMap && (
    <Button
      variant="secondary"
      size="small"
      aria-expanded={hasList}
      iconEnd={hasList ? <RiArrowUpSLine /> : <RiArrowDownSLine />}
      onPress={() => setList(hasList ? 'hidden' : 'shown')}
      style={{ flex: 'none' }}
    >
      List
    </Button>
  );
  const showOnMap = (id?: string) => {
    if (id !== undefined) {
      setSelected(now => ({ ids: [id], zoomTo: (now?.zoomTo ?? 0) + 1 }));
    }
  };
  const select = (ids: string[]) => setSelected(now => ({ ...now, ids }));
  const close = () => setSelected(undefined);

  return (
    <Container>
      <Flex direction="column" gap="4">
        <Flex gap="4" style={{ flexWrap: 'wrap' }}>
          <Choice
            label="Show"
            options={types}
            selected={type}
            onChange={next => {
              close();
              setType(next);
            }}
          />
          {/* Media isn't looked up, so this says nothing about it. */}
          {!isMedia && (
            <Choice
              label="Found"
              options={FOUND}
              selected={found}
              onChange={setFound}
            />
          )}
        </Flex>
        <MapAlert isSetUp={isSetUp} hasFailed={hasFailed} />
        {/* Whatever the filters are, as it is about the setup and not the addresses. */}
        {!isMedia && failedCount > 0 && (
          <Alert
            status="warning"
            icon
            role="alert"
            title={`Could not look up ${failedCount} of ${all.length} addresses`}
            description="The addresses may be fine. Check that maps.geocoding.apiKey is set and that Google accepts it. The log of the backend says why lookups failed."
          />
        )}
        <Flex gap="4" align="start" style={{ flexWrap: 'wrap' }}>
          {hasMap && (
            <div style={{ flex: '2 1 20rem', minWidth: 0, height: '65vh' }}>
              <MapFrame
                groups={groups}
                media={mediaGroups}
                selected={selection?.id}
                selectedMedia={isMedia ? selected?.ids : undefined}
                zoomTo={selected?.zoomTo}
                onSelect={id => select([id])}
                onSelectMedia={select}
                onFailed={() => setHasFailed(true)}
              />
            </div>
          )}
          <Flex
            direction="column"
            gap="4"
            style={{ flex: isNarrow ? 'none' : '1 1 18rem', minWidth: 0 }}
          >
            {isMedia ? (
              <Loaded key="media" what="media assets" state={media}>
                {assets => (
                  <>
                    {hasMap && chosenMedia.length > 0 && (
                      <MediaSelection assets={chosenMedia} onClose={close} />
                    )}
                    <Flex justify="between" align="center" gap="3">
                      <Text as="p" color="secondary" role="status">
                        {assets?.length
                          ? `${assets.length} with a location`
                          : 'No media assets with a location'}
                      </Text>
                      {listToggle}
                    </Flex>
                    {hasList && (
                      <MediaList
                        label="Media assets"
                        assets={assets ?? NO_MEDIA}
                        onShow={
                          hasMap
                            ? asset =>
                                showOnMap(
                                  mediaGroups.find(group =>
                                    group.assets.includes(asset),
                                  )?.id,
                                )
                            : undefined
                        }
                      />
                    )}
                  </>
                )}
              </Loaded>
            ) : (
              <Loaded
                key="locations"
                what="places and people"
                state={locations}
              >
                {() => (
                  <>
                    {selection && (
                      <Selection
                        id={selection.id}
                        title={selection.label}
                        onClose={close}
                      >
                        <LocationList
                          key={selection.id}
                          label={selection.label}
                          locations={selection.locations}
                        />
                      </Selection>
                    )}
                    <Flex justify="between" align="center" gap="3">
                      <Text as="p" color="secondary" role="status">
                        {shown.length === 0
                          ? 'Nothing to show'
                          : `${groups.reduce(
                              (sum, group) => sum + group.locations.length,
                              0,
                            )} of ${shown.length} found`}
                      </Text>
                      {listToggle}
                    </Flex>
                    {hasList && (
                      <LocationList
                        label="Places and people"
                        locations={shown}
                        onShow={
                          hasMap
                            ? location =>
                                showOnMap(
                                  groups.find(group =>
                                    group.locations.includes(location),
                                  )?.id,
                                )
                            : undefined
                        }
                      />
                    )}
                    {!hasMap && groups.length > 0 && (
                      // Google's terms want this where what it found is shown without its map.
                      <Text
                        variant="body-small"
                        color="secondary"
                        translate="no"
                      >
                        Google Maps
                      </Text>
                    )}
                  </>
                )}
              </Loaded>
            )}
          </Flex>
        </Flex>
      </Flex>
    </Container>
  );
}
