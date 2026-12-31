import { DEFAULT_NAMESPACE, Entity } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { useCookieAuthRefresh } from '@backstage/plugin-auth-react';
import { EntityRefLink, useEntity } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Alert,
  Button,
  Cell,
  Column,
  Flex,
  Row,
  Skeleton,
  TableBody,
  TableHeader,
  TableRoot,
  Text,
} from '@backstage/ui';
import {
  getBucketLocation,
  getFilesystemMounts,
  getFilesystemServer,
  isUsableFolder,
  isUsableKey,
  STORAGE_PLUGIN_ID,
  StorageObject,
  storageObjectDeletePermission,
  storageObjectReadPermission,
  storageObjectWritePermission,
} from '@beverts312/backstage-plugin-storage-common';
import {
  FolderAction,
  ObjectAction,
} from '@beverts312/backstage-plugin-storage-react';
import { RiFileLine, RiFolderLine } from '@remixicon/react';
import {
  ChangeEvent,
  CSSProperties,
  ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import { BucketName, storageApiRef } from '../api';
import { DeleteDialog } from './DeleteDialog';
import { baseName, formatSize, messageOf } from './format';
import { UploadDialog } from './UploadDialog';
import { useObjects } from './useObjects';

const FOLDER_PARAM = 'folder';

const NAME_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 8,
  overflowWrap: 'anywhere',
};
const LINK_STYLE: CSSProperties = {
  height: 'auto',
  padding: 0,
  textAlign: 'start',
  whiteSpace: 'normal',
  textDecoration: 'underline',
};

const loading = (
  <Flex direction="column" gap="2" role="status" aria-label="Loading">
    <Skeleton height={20} />
    <Skeleton height={20} width="60%" />
  </Flex>
);

interface Place {
  /** The bucket's own name, which can differ from the entity's. */
  name: string;
  description: ReactNode;
  /** Whether it can only be read, whatever the user may do. */
  isReadOnly: boolean;
}

function getPlace(entity: Entity): Place | undefined {
  const location = getBucketLocation(entity);
  if (location) {
    return {
      name: location.bucket,
      description: (
        <>
          {location.vendor === 'aws' ? 'S3 bucket' : 'Cloud Storage bucket'}
          {location.accountRef && (
            <>
              {' in '}
              <EntityRefLink entityRef={location.accountRef} />
            </>
          )}
        </>
      ),
      isReadOnly: false,
    };
  }
  if (!getFilesystemMounts(entity).length) {
    return undefined;
  }
  const server = getFilesystemServer(entity);
  return {
    name: entity.metadata.title ?? entity.metadata.name,
    description: (
      <>
        File system
        {server && (
          <>
            {' on '}
            <EntityRefLink entityRef={server} />
          </>
        )}
      </>
    ),
    isReadOnly: true,
  };
}

/** The entity page tab with the objects of a bucket or mounted file system. */
export function ObjectsContent(props: {
  actions?: ObjectAction[];
  folderActions?: FolderAction[];
}) {
  const { actions = [], folderActions = [] } = props;
  const { entity } = useEntity();
  const { allowed, loading: isLoading } = usePermission({
    permission: storageObjectReadPermission,
  });
  const place = getPlace(entity);
  if (!place) {
    return null;
  }
  if (isLoading) {
    return loading;
  }
  if (!allowed) {
    return (
      <Alert
        status="info"
        icon
        title="You don't have access to the objects of buckets and file systems"
      />
    );
  }
  const { namespace = DEFAULT_NAMESPACE, name } = entity.metadata;
  return (
    <ObjectBrowser
      // Another bucket starts anew.
      key={`${namespace}/${name}`}
      bucket={{ namespace, name }}
      place={place}
      entity={entity}
      actions={actions}
      folderActions={folderActions}
    />
  );
}

/** The bucket and each folder down to the open one, to go back to. */
function Breadcrumbs(props: {
  bucketName: string;
  folder: string;
  onOpen: (folder: string) => void;
}) {
  const { bucketName, folder, onOpen } = props;
  const parts = folder.split('/').slice(0, -1);
  const crumbs = [
    { name: bucketName, folder: '' },
    ...parts.map((name, i) => ({
      name,
      folder: `${parts.slice(0, i + 1).join('/')}/`,
    })),
  ];
  return (
    <nav aria-label="Folders">
      <Flex align="center" gap="2" style={{ flexWrap: 'wrap' }}>
        {crumbs.map((crumb, i) =>
          i === crumbs.length - 1 ? (
            <Text key={crumb.folder} weight="bold" aria-current="page">
              {crumb.name}
            </Text>
          ) : (
            <Flex key={crumb.folder} align="center" gap="2">
              <Button
                variant="tertiary"
                size="small"
                style={LINK_STYLE}
                onPress={() => onOpen(crumb.folder)}
              >
                {crumb.name}
              </Button>
              <Text color="secondary" aria-hidden>
                /
              </Text>
            </Flex>
          ),
        )}
      </Flex>
    </nav>
  );
}

function ObjectBrowser(props: {
  bucket: BucketName;
  place: Place;
  entity: Entity;
  /** What other plugins can do with an object. */
  actions: ObjectAction[];
  /** What other plugins can do with the open folder. */
  folderActions: FolderAction[];
}) {
  const { bucket, place, entity, actions, folderActions } = props;
  const storageApi = useApi(storageApiRef);
  const [params, setParams] = useSearchParams();
  const folder = params.get(FOLDER_PARAM) ?? '';
  const { list, error, isLoading, reload, loadMore } = useObjects(
    bucket,
    folder,
  );
  const { allowed: mayWrite } = usePermission({
    permission: storageObjectWritePermission,
  });
  const { allowed: mayDelete } = usePermission({
    permission: storageObjectDeletePermission,
  });
  const canWrite = mayWrite && !place.isReadOnly;
  const canDelete = mayDelete && !place.isReadOnly;
  // With this the browser can save files by itself, also large ones.
  const cookie = useCookieAuthRefresh({ pluginId: STORAGE_PLUGIN_ID });
  const fileInput = useRef<HTMLInputElement>(null);
  const [upload, setUpload] = useState<File>();
  const [toDelete, setToDelete] = useState<string>();
  const [done, setDone] = useState<string>();
  const [running, setRunning] = useState<{
    action: ObjectAction;
    object: StorageObject;
  }>();
  const [folderAction, setFolderAction] = useState<FolderAction>();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [bulk, setBulk] = useState<{
    Dialog: NonNullable<ObjectAction['BulkDialog']>;
    objects: StorageObject[];
  }>();
  // Also when the browser goes back. What can't be seen shouldn't be selected.
  useEffect(() => setSelected(new Set()), [folder]);

  const isFor = ({ filter }: ObjectAction, object: StorageObject) =>
    filter?.(object, entity) ?? true;
  const bulkActions = actions.filter(({ BulkDialog }) => BulkDialog);
  const selectable = (list?.objects ?? []).filter(
    object =>
      isUsableKey(object.key) &&
      bulkActions.some(action => isFor(action, object)),
  );
  const selectableKeys = new Set(selectable.map(({ key }) => key));
  // Without those that are gone since.
  const chosen = selectable.filter(({ key }) => selected.has(key));

  const open = (next: string) => {
    setDone(undefined);
    setParams(current => {
      const changed = new URLSearchParams(current);
      if (next) {
        changed.set(FOLDER_PARAM, next);
      } else {
        changed.delete(FOLDER_PARAM);
      }
      return changed;
    });
  };
  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // So that the same file can be chosen again.
    event.target.value = '';
    setDone(undefined);
    setUpload(file);
  };
  const download = async (key: string) => {
    const link = document.createElement('a');
    link.href = await storageApi.getDownloadUrl(bucket, key);
    // A new tab, so that an error doesn't take the place of Backstage.
    link.target = '_blank';
    link.rel = 'noopener';
    link.click();
  };

  const rows: Array<{ id: string; name: string; cells: ReactNode[] }> = [
    ...(list?.folders ?? []).map(key => ({
      id: key,
      name: baseName(key),
      cells: [
        <span style={NAME_STYLE}>
          <RiFolderLine size={16} aria-label="Folder" />
          {isUsableFolder(key) ? (
            <Button
              variant="tertiary"
              size="small"
              style={LINK_STYLE}
              onPress={() => open(key)}
            >
              {baseName(key)}
            </Button>
          ) : (
            <Text color="secondary">{key} (can't be opened here)</Text>
          )}
        </span>,
        null,
        null,
        null,
      ],
    })),
    ...(list?.objects ?? []).map(object => {
      const { key, size, updated } = object;
      return {
        id: key,
        name: baseName(key),
        cells: [
          <span style={NAME_STYLE}>
            <RiFileLine size={16} aria-label="File" />
            {isUsableKey(key) ? (
              <Text>{baseName(key)}</Text>
            ) : (
              <Text color="secondary">{key} (can't be opened here)</Text>
            )}
          </span>,
          <Text>{formatSize(size)}</Text>,
          <Text>{new Date(updated).toLocaleString()}</Text>,
          isUsableKey(key) && (
            <Flex gap="2">
              <Button
                variant="secondary"
                size="small"
                aria-label={`Download ${baseName(key)}`}
                isDisabled={cookie.status !== 'success'}
                onPress={() => download(key)}
              >
                Download
              </Button>
              {actions
                .filter(action => isFor(action, object))
                .map(action => (
                  <Button
                    key={action.id}
                    variant="secondary"
                    size="small"
                    aria-label={`${action.title} ${baseName(key)}`}
                    onPress={() => {
                      setDone(undefined);
                      setRunning({ action, object });
                    }}
                  >
                    {action.title}
                  </Button>
                ))}
              {canDelete && (
                <Button
                  variant="tertiary"
                  size="small"
                  destructive
                  aria-label={`Delete ${baseName(key)}`}
                  onPress={() => {
                    setDone(undefined);
                    setToDelete(key);
                  }}
                >
                  Delete
                </Button>
              )}
            </Flex>
          ),
        ],
      };
    }),
  ];

  return (
    <Flex direction="column" gap="4">
      <Flex
        justify="between"
        align="center"
        gap="4"
        style={{ flexWrap: 'wrap' }}
      >
        <Flex direction="column" gap="1">
          <Breadcrumbs bucketName={place.name} folder={folder} onOpen={open} />
          {/* An entity can have another name than its bucket. */}
          <Text as="p" variant="body-small" color="secondary">
            {place.description}
          </Text>
        </Flex>
        <Flex gap="2">
          <Button
            variant="secondary"
            isDisabled={isLoading}
            onPress={() => {
              setDone(undefined);
              reload();
            }}
          >
            Refresh
          </Button>
          {folderActions.map(action => (
            <Button
              key={action.id}
              variant="secondary"
              onPress={() => {
                setDone(undefined);
                setFolderAction(action);
              }}
            >
              {action.title}
            </Button>
          ))}
          {canWrite && list && (
            <>
              <Button
                variant="primary"
                onPress={() => fileInput.current?.click()}
              >
                Upload
              </Button>
              <input
                ref={fileInput}
                hidden
                aria-label="File to upload"
                type="file"
                onChange={onFile}
              />
            </>
          )}
        </Flex>
      </Flex>
      {done && <Alert status="success" icon role="status" title={done} />}
      {cookie.status === 'error' && (
        <Alert
          status="warning"
          icon
          role="alert"
          title="Files can't be downloaded right now"
          customActions={
            <Button size="small" variant="secondary" onPress={cookie.retry}>
              Try again
            </Button>
          }
        />
      )}
      {selectable.length > 0 && (
        <Flex align="center" gap="3" style={{ flexWrap: 'wrap' }}>
          <Text color="secondary" role="status">
            {chosen.length} selected
          </Text>
          {bulkActions.map(action => {
            const objects = chosen.filter(object => isFor(action, object));
            return (
              <Button
                key={action.id}
                variant="secondary"
                size="small"
                isDisabled={!objects.length}
                onPress={() => {
                  setDone(undefined);
                  setBulk({ Dialog: action.BulkDialog!, objects });
                }}
              >
                {action.title} selected
              </Button>
            );
          })}
        </Flex>
      )}
      {rows.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <TableRoot
            aria-label="Objects"
            style={{ minWidth: 800 }}
            selectionMode={selectable.length ? 'multiple' : 'none'}
            selectedKeys={chosen.map(({ key }) => key)}
            onSelectionChange={keys =>
              setSelected(
                new Set(
                  keys === 'all' ? selectableKeys : [...keys].map(String),
                ),
              )
            }
            disabledKeys={rows
              .map(({ id }) => id)
              .filter(id => !selectableKeys.has(id))}
            // Their buttons still work.
            disabledBehavior="selection"
          >
            <TableHeader>
              <Column id="name" isRowHeader style={{ width: '40%' }}>
                Name
              </Column>
              <Column id="size">Size</Column>
              <Column id="updated">Modified</Column>
              <Column id="actions" style={{ width: 280 }}>
                Actions
              </Column>
            </TableHeader>
            <TableBody dependencies={[list, cookie.status, canDelete, actions]}>
              {rows.map(({ id, name, cells }) => (
                <Row key={id} id={id} textValue={name}>
                  {cells.map((cell, i) => (
                    <Cell key={i}>{cell}</Cell>
                  ))}
                </Row>
              ))}
            </TableBody>
          </TableRoot>
        </div>
      )}
      {list && rows.length === 0 && !isLoading && !error && (
        <Text color="secondary">
          {folder ? 'This folder is empty.' : 'There are no files here.'}
        </Text>
      )}
      {error && (
        <Alert
          status="danger"
          icon
          role="alert"
          title="Could not get the objects"
          description={messageOf(error)}
        />
      )}
      {isLoading && loading}
      {list?.nextPageToken && !isLoading && (
        <div>
          <Button variant="secondary" onPress={loadMore}>
            Load more
          </Button>
        </div>
      )}
      {upload && list && (
        <UploadDialog
          bucket={bucket}
          folder={folder}
          file={upload}
          maxBytes={list.maxUploadBytes}
          onClose={() => setUpload(undefined)}
          onUploaded={() => {
            setUpload(undefined);
            setDone('The file is uploaded');
            reload();
          }}
        />
      )}
      {running && (
        <running.action.Dialog
          entity={entity}
          object={running.object}
          onClose={() => setRunning(undefined)}
        />
      )}
      {folderAction && (
        <folderAction.Dialog
          entity={entity}
          folder={folder}
          onClose={() => setFolderAction(undefined)}
        />
      )}
      {bulk && (
        <bulk.Dialog
          entity={entity}
          objects={bulk.objects}
          onDone={objects =>
            setSelected(current => {
              const rest = new Set(current);
              objects.forEach(({ key }) => rest.delete(key));
              return rest;
            })
          }
          onClose={() => setBulk(undefined)}
        />
      )}
      {toDelete && (
        <DeleteDialog
          bucket={bucket}
          objectKey={toDelete}
          onClose={() => setToDelete(undefined)}
          onDeleted={() => {
            setToDelete(undefined);
            setDone('The file is deleted');
            reload();
          }}
        />
      )}
    </Flex>
  );
}
