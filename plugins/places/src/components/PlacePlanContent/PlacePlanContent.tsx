import {
  DEFAULT_NAMESPACE,
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  entityPresentationSnapshot,
  useEntity,
  useEntityRefLink,
} from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import { Alert, Flex, Skeleton } from '@backstage/ui';
import {
  BuildingSpec,
  OutdoorSpec,
  RoomSpec,
  getPlaceSpec,
  placesLayoutWritePermission,
} from '@beverts312/backstage-plugin-places-common';
import { ReactNode, useCallback, useMemo } from 'react';
import useAsyncRetry from 'react-use/lib/useAsyncRetry';
import {
  getBuildingContents,
  getRoomContents,
  getRoomWithBuilding,
} from '../../api';
import { placesApiRef } from '@beverts312/backstage-plugin-places-react';
import { PlanExtensions, planExtensionsApiRef } from '../../planExtensions';
import { FullScreenArea } from '../FullScreen';
import { InvalidPlace } from '../InvalidPlace';
import { LayoutError } from '../LayoutError';
import type { EditorData } from '../PlanEditor/draft';
import { LazyPlanEditor } from '../PlanEditor/LazyPlanEditor';
import { EditButton, canEdit, toEditorData, useEditing } from './editing';
import { LayoutHistoryButton, VersionBanner } from './LayoutHistory';
import { ImportLayouts } from './ImportLayouts';
import { PlanWithList } from './PlanWithList';
import { Switch } from './Switch';
import { layersFor } from './layersFor';
import { useAllowed } from './useAllowed';
import { use3d } from './use3d';
import { useUrlState } from './useUrlState';
import { getRoomModel, getViews } from './views';

/**
 * How the URL names a room of a building: by its name, with the namespace if it
 * isn't the building's.
 */
function roomParamOf(ref: string, building: Entity): string {
  const { namespace, name } = parseEntityRef(ref);
  const own = building.metadata.namespace ?? DEFAULT_NAMESPACE;
  return namespace === own.toLocaleLowerCase('en-US')
    ? name
    : `${namespace}/${name}`;
}

function Loaded<T>(props: {
  state: { value?: T; error?: Error };
  children: (value: T) => ReactNode;
}) {
  const { value, error } = props.state;
  if (error) {
    return (
      <Alert
        status="danger"
        icon
        role="alert"
        title="Could not load the floor plan"
        description={error.message}
      />
    );
  }
  return value ? (
    <FullScreenArea>{props.children(value)}</FullScreenArea>
  ) : (
    <Skeleton
      width="100%"
      height={400}
      role="status"
      aria-label="Loading the floor plan"
    />
  );
}

function BuildingPlan(props: {
  entity: Entity;
  spec: BuildingSpec;
  extensions: PlanExtensions;
}) {
  const { entity, spec, extensions } = props;
  const catalogApi = useApi(catalogApiRef);
  const hrefOf = useEntityRefLink();
  const placesApi = useApi(placesApiRef);
  const url = useUrlState();
  const title = entityPresentationSnapshot(entity).primaryTitle;
  const buildingRef = stringifyEntityRef(entity);
  const { allowed: canChange } = usePermission({
    permission: placesLayoutWritePermission,
  });
  /** The save whose layout is shown, if not that of now. */
  const version = Number(url.get('version')) || undefined;
  const showCurrent = () => url.replace({ version: undefined });
  const load = useCallback(async () => {
    const earlier =
      version === undefined
        ? undefined
        : await placesApi.getLayoutsAt(buildingRef, version);
    const contents = await getBuildingContents(
      {
        catalogApi,
        placesApi: earlier
          ? { getLayouts: async () => earlier.layouts }
          : placesApi,
      },
      entity,
      spec,
      hrefOf,
    );
    // Once, as the 3D view is made again for another model.
    return {
      ...contents,
      views: getViews(contents, title),
      save: earlier?.save,
    };
  }, [
    catalogApi,
    placesApi,
    entity,
    hrefOf,
    spec,
    title,
    version,
    buildingRef,
  ]);
  const state = useAsyncRetry(load, [load]);
  const editing = useEditing(state);
  const choice = use3d(
    Boolean(state.value?.views.some(({ model }) => model !== undefined)),
  );

  if (editing.contents) {
    const close = (id: string) => url.replace({ floor: id, room: undefined });
    return (
      <LazyPlanEditor
        title={title}
        data={toEditorData(entity, editing.contents)}
        viewId={editing.viewId}
        load={async () => {
          const latest = await load();
          if (latest.layoutError) {
            throw latest.layoutError;
          }
          return toEditorData(entity, latest);
        }}
        onSaved={id => {
          close(id);
          editing.finish();
        }}
        onCancel={id => {
          close(id);
          editing.stop();
        }}
      />
    );
  }
  const plan = (
    <Loaded state={state}>
      {contents => {
        const { elsewhere, misplaced } = contents;
        const views = contents.views.filter(
          ({ isOnly3d }) => !isOnly3d || !choice.problem,
        );
        const roomParam = url.get('room');
        const isSelected = ({ ref }: { ref: string }) =>
          roomParam !== undefined && roomParamOf(ref, entity) === roomParam;
        const inUrl = views.find(({ id }) => id === url.get('floor'));
        // A room is on one floor, so it decides if both are in the URL. One
        // that is on none is on them all.
        const view =
          [...(inUrl ? [inUrl] : []), ...views].find(({ rooms }) =>
            rooms.some(isSelected),
          ) ??
          inUrl ??
          views[0];
        const rooms = view?.rooms ?? elsewhere.rooms;
        return (
          <Flex direction="column" gap="4">
            <LayoutError error={contents.layoutError} />
            {version === undefined && (
              <ImportLayouts layouts={contents.toImport} onDone={state.retry} />
            )}
            {misplaced.length > 0 && (
              <Alert
                status="warning"
                icon
                title="Some places are on a floor this building doesn't have"
                description={misplaced
                  .map(room => `${room.title} (${room.floor})`)
                  .join(', ')}
              />
            )}
            <Flex
              align="center"
              justify="between"
              gap="2"
              style={{ flexWrap: 'wrap' }}
            >
              {views.length > 1 ? (
                <Switch
                  label="Floor"
                  options={views}
                  selected={view.id}
                  onChange={id => url.replace({ floor: id, room: undefined })}
                />
              ) : (
                <span />
              )}
              <Flex gap="2">
                {canChange &&
                  version === undefined &&
                  !contents.layoutError &&
                  view &&
                  canEdit(contents, view) && (
                    <EditButton
                      isFocused={editing.hasStopped}
                      onPress={() => editing.start(contents, view.id)}
                    />
                  )}
                {(canChange || contents.layouts.length > 0) && (
                  <LayoutHistoryButton
                    building={entity}
                    layouts={contents.layouts}
                    places={contents.places}
                    canChange={canChange}
                    hrefOf={id => url.hrefWith({ version: `${id}` })}
                    onChanged={
                      version === undefined ? state.retry : showCurrent
                    }
                  />
                )}
              </Flex>
            </Flex>
            <PlanWithList
              // Another floor starts zoomed out.
              key={view?.id}
              label={view ? `${title}, ${view.title}` : title}
              rooms={rooms}
              items={view ? view.items : elsewhere.items}
              building={view?.building}
              model={view?.model}
              isOnly3d={view?.isOnly3d}
              leftOut={view?.leftOut}
              choice={choice}
              {...extensions}
              layers={layersFor(extensions.layers, [
                ...contents.views,
                elsewhere,
              ])}
              selection={{
                selected: rooms.find(isSelected)?.ref,
                hrefOf: ref =>
                  url.hrefWith({
                    room: roomParamOf(ref, entity),
                    floor: view?.id,
                  }),
                onClose: () =>
                  url.replace({ room: undefined, floor: view?.id }),
              }}
            />
          </Flex>
        );
      }}
    </Loaded>
  );
  return version === undefined ? (
    plan
  ) : (
    <Flex direction="column" gap="4">
      <VersionBanner
        buildingRef={buildingRef}
        id={version}
        // Another one is still there while this one loads.
        save={state.value?.save?.id === version ? state.value.save : undefined}
        places={state.value?.places ?? []}
        canChange={canChange}
        onLeave={showCurrent}
      />
      {plan}
    </Flex>
  );
}

function RoomPlan(props: {
  entity: Entity;
  spec: RoomSpec | OutdoorSpec;
  extensions: PlanExtensions;
}) {
  const { entity, spec, extensions } = props;
  const catalogApi = useApi(catalogApiRef);
  const hrefOf = useEntityRefLink();
  const placesApi = useApi(placesApiRef);
  const { allowed: canChange } = usePermission({
    permission: placesLayoutWritePermission,
  });
  const load = useCallback(async () => {
    // The building is for its height and units. The plan works without them.
    const {
      spec: measured,
      building,
      layoutError,
      layout,
    } = await getRoomWithBuilding({ catalogApi, placesApi }, entity, spec);
    const room = await getRoomContents(catalogApi, entity, measured, hrefOf);
    return {
      room,
      model:
        measured.type === 'room'
          ? getRoomModel(room, measured, building)
          : undefined,
      layoutError,
      editor: {
        views: [{ id: 'room', title: room.title, rooms: [room] }],
        layouts: layout ? [layout] : [],
        units: building?.units,
      } satisfies EditorData,
    };
  }, [catalogApi, placesApi, entity, hrefOf, spec]);
  const state = useAsyncRetry(load, [load]);
  const editing = useEditing(state);
  const choice = use3d(state.value?.model !== undefined);
  if (editing.contents) {
    return (
      <LazyPlanEditor
        title={editing.contents.room.title}
        data={editing.contents.editor}
        load={async () => {
          const latest = await load();
          if (latest.layoutError) {
            throw latest.layoutError;
          }
          return latest.editor;
        }}
        onSaved={editing.finish}
        onCancel={editing.stop}
      />
    );
  }
  return (
    <Loaded state={state}>
      {contents => {
        const { room, model, layoutError } = contents;
        return (
          <Flex direction="column" gap="4">
            <LayoutError error={layoutError} />
            {canChange && !layoutError && room.outline && (
              <Flex justify="end">
                <EditButton
                  isFocused={editing.hasStopped}
                  onPress={() => editing.start(contents)}
                />
              </Flex>
            )}
            <PlanWithList
              label={room.title}
              rooms={[room]}
              model={model}
              choice={choice}
              {...extensions}
              layers={layersFor(extensions.layers, [{ rooms: [room] }])}
            />
          </Flex>
        );
      }}
    </Loaded>
  );
}

/**
 * The floor plans of a building, or of a room or outdoor place, and all that is
 * in it.
 */
export function PlacePlanContent() {
  const { entity } = useEntity();
  const installed = useApi(planExtensionsApiRef);
  const extensions = {
    layers: useAllowed(installed.layers),
    sections: installed.sections,
    controls: useAllowed(installed.controls),
  };
  // The same for as long as the entity is, as plans are loaded for it.
  const parsed = useMemo(() => getPlaceSpec(entity), [entity]);
  if (!parsed) {
    return null;
  }
  if (!parsed.success) {
    return <InvalidPlace errors={parsed.errors} />;
  }
  return parsed.data.type === 'building' ? (
    <BuildingPlan entity={entity} spec={parsed.data} extensions={extensions} />
  ) : (
    <RoomPlan entity={entity} spec={parsed.data} extensions={extensions} />
  );
}
