import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { useApi } from '@backstage/frontend-plugin-api';
import { entityPresentationSnapshot } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Link,
  Skeleton,
  Text,
} from '@backstage/ui';
import {
  createLayoutFile,
  LayoutInFile,
  LayoutSave,
} from '@beverts312/backstage-plugin-places-common';
import { ChangeEvent, useRef, useState } from 'react';
import useAsync from 'react-use/lib/useAsync';
import useAsyncFn from 'react-use/lib/useAsyncFn';
import { BuildingContents, importLayoutFile } from '../../api';
import { placesApiRef } from '@beverts312/backstage-plugin-places-react';

/** The backend's own message, rather than that a request failed. */
const messageOf = (error: Error) =>
  ResponseError.is(error) ? error.cause.message : error.message;

const timeOf = (save: LayoutSave) =>
  new Date(save.savedAt).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

const nameOf = (ref: string) => entityPresentationSnapshot(ref).primaryTitle;

type Places = BuildingContents['places'];

function describe(save: LayoutSave, all: Places): string {
  const { kind, placeRefs, savedBy } = save;
  const user = nameOf(savedBy);
  const places =
    placeRefs.length === 1
      ? all.find(({ ref }) => ref === placeRefs[0])?.title ??
        nameOf(placeRefs[0])
      : `${placeRefs.length} places`;
  switch (kind) {
    case 'first':
      return `The first one known, last changed by ${user}`;
    case 'move':
      return `${user} moved something out of ${places}`;
    case 'restore':
      return `${user} restored an earlier layout, which changed ${places}`;
    default:
      return `${user} changed ${places}`;
  }
}

function Failed(props: { title: string; error?: Error }) {
  return props.error ? (
    <Alert
      status="danger"
      icon
      role="alert"
      title={props.title}
      description={messageOf(props.error)}
    />
  ) : null;
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function Saves(props: {
  buildingRef: string;
  places: Places;
  hrefOf: (id: number) => string;
}) {
  const { buildingRef, places, hrefOf } = props;
  const placesApi = useApi(placesApiRef);
  /** The pages after the first. */
  const [older, setOlder] = useState<LayoutSave[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const { value: first, error } = useAsync(async () => {
    const page = await placesApi.getLayoutHistory(buildingRef);
    setHasMore(page.hasMore);
    return page.saves;
  }, [placesApi, buildingRef]);
  const saves = [...(first ?? []), ...older];
  const [more, loadMore] = useAsyncFn(async () => {
    const page = await placesApi.getLayoutHistory(
      buildingRef,
      saves[saves.length - 1].id,
    );
    setOlder([...older, ...page.saves]);
    setHasMore(page.hasMore);
  }, [placesApi, buildingRef, saves, older]);

  if (!first && !error) {
    return (
      <div role="status" aria-label="Loading the history">
        <Skeleton height={120} />
      </div>
    );
  }
  return (
    <>
      <Failed title="Could not load the history" error={error ?? more.error} />
      {first?.length === 0 && (
        <Text>Nothing was saved yet. Each save shows here.</Text>
      )}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {saves.map((save, i) => (
          <li key={save.id} style={{ padding: '8px 0' }}>
            {i === 0 ? (
              <Text weight="bold">{timeOf(save)}, now</Text>
            ) : (
              <Link href={hrefOf(save.id)}>{timeOf(save)}</Link>
            )}
            <Text as="p" variant="body-small" color="secondary">
              {describe(save, places)}
            </Text>
          </li>
        ))}
      </ul>
      {hasMore && (
        <Button variant="secondary" isPending={more.loading} onPress={loadMore}>
          Show older
        </Button>
      )}
    </>
  );
}

/**
 * The button for every version of a building's layout, and for a file with the
 * one that is shown.
 */
export function LayoutHistoryButton(props: {
  building: Entity;
  /** What is shown now. */
  layouts: LayoutInFile[];
  /** The building, and its rooms and outdoor places. */
  places: Places;
  canChange: boolean;
  /** The page of a version. */
  hrefOf: (id: number) => string;
  /** After something was imported. */
  onChanged: () => void;
}) {
  const { building, layouts, places, canChange, hrefOf, onChanged } = props;
  const buildingRef = stringifyEntityRef(building);
  const placesApi = useApi(placesApiRef);
  const [isOpen, setIsOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  /** Makes the list again after an import. */
  const [imports, setImports] = useState(0);
  const [imported, importFile] = useAsyncFn(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) {
        return undefined;
      }
      const text = await file.text();
      // So that the same file can be chosen again.
      if (input.current) {
        input.current.value = '';
      }
      const result = await importLayoutFile(placesApi, {
        text,
        buildingRef,
        placeRefs: places.map(({ ref }) => ref),
      });
      setImports(count => count + 1);
      onChanged();
      return result;
    },
    [placesApi, buildingRef, places, onChanged],
  );
  return (
    <>
      <Button size="small" variant="secondary" onPress={() => setIsOpen(true)}>
        History
      </Button>
      <Dialog isOpen={isOpen} onOpenChange={setIsOpen} width={520} height={600}>
        <DialogHeader>Layout history</DialogHeader>
        <DialogBody>
          <Flex direction="column" gap="4">
            <Failed title="Could not import the file" error={imported.error} />
            {imported.value && !imported.loading && (
              <Alert
                status={imported.value.leftOut.length ? 'warning' : 'success'}
                icon
                role="status"
                title="Imported the file"
                description={
                  imported.value.leftOut.length
                    ? `Left out, as they are not in the building: ${imported.value.leftOut.join(
                        ', ',
                      )}`
                    : undefined
                }
              />
            )}
            {/* Following a link to a version closes it. */}
            <div
              role="presentation"
              onClick={({ target }) =>
                target instanceof Element &&
                target.closest('a') &&
                setIsOpen(false)
              }
            >
              <Saves
                key={imports}
                buildingRef={buildingRef}
                places={places}
                hrefOf={hrefOf}
              />
            </div>
          </Flex>
        </DialogBody>
        <DialogFooter>
          {canChange && (
            <>
              <input
                ref={input}
                type="file"
                accept=".json,application/json"
                aria-label="Layout file"
                hidden
                onChange={importFile}
              />
              <Button
                variant="secondary"
                isPending={imported.loading}
                onPress={() => input.current?.click()}
              >
                Import file
              </Button>
            </>
          )}
          <Button
            variant="secondary"
            isDisabled={!layouts.length}
            onPress={() =>
              download(
                `${building.metadata.name}-layout.json`,
                createLayoutFile(building, layouts),
              )
            }
          >
            Export file
          </Button>
        </DialogFooter>
      </Dialog>
    </>
  );
}

/** Says that an earlier layout is shown, and restores it for those who may. */
export function VersionBanner(props: {
  buildingRef: string;
  id: number;
  /** Once it is loaded. */
  save?: LayoutSave;
  places: Places;
  canChange: boolean;
  /** To the current layout. */
  onLeave: () => void;
}) {
  const { buildingRef, id, save, places, canChange, onLeave } = props;
  const placesApi = useApi(placesApiRef);
  const [{ loading, error }, restore] = useAsyncFn(async () => {
    await placesApi.restoreLayouts(buildingRef, id);
    onLeave();
  }, [placesApi, buildingRef, id, onLeave]);
  return (
    <>
      <Alert
        status="info"
        icon
        title={
          save
            ? `This is the layout of ${timeOf(save)}`
            : 'This is an earlier layout'
        }
        description={save && describe(save, places)}
        customActions={
          <Flex gap="2">
            <Button size="small" variant="secondary" onPress={onLeave}>
              Back to now
            </Button>
            {canChange && save && (
              <Button size="small" isPending={loading} onPress={restore}>
                Restore
              </Button>
            )}
          </Flex>
        }
      />
      <Failed title="Could not restore it" error={error} />
    </>
  );
}
