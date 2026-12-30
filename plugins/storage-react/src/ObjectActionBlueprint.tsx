import { Entity } from '@backstage/catalog-model';
import {
  createExtensionBlueprint,
  createExtensionDataRef,
  ExtensionBoundary,
} from '@backstage/frontend-plugin-api';
import { StorageObject } from '@beverts312/backstage-plugin-storage-common';

const KIND = 'storage-object-action';

/** @public */
export interface ObjectActionDialogProps {
  /** The bucket. */
  entity: Entity;
  object: StorageObject;
  onClose: () => void;
}

/** @public */
export interface BulkObjectActionDialogProps {
  /** The bucket. */
  entity: Entity;
  /** Those that are selected and pass the `filter` of the action. At least one. */
  objects: StorageObject[];
  /** Call this with the objects that need nothing more. They are then not selected. */
  onDone: (objects: StorageObject[]) => void;
  onClose: () => void;
}

/** @public */
export interface ObjectActionBlueprintParams {
  /** The text of its button, such as `Import`. */
  title: string;
  /** Which objects have it. Defaults to all that can be opened. */
  filter?: (object: StorageObject, bucket: Entity) => boolean;
  /** Gets the dialog that opens with the button. It is there while it is open. */
  loader: () => Promise<(props: ObjectActionDialogProps) => JSX.Element>;
  /** Gets a dialog for many objects at once. With it, people can select objects. */
  bulkLoader?: () => Promise<
    (props: BulkObjectActionDialogProps) => JSX.Element
  >;
}

/** An action, as the storage plugin gets it. @public */
export interface ObjectAction
  extends Pick<ObjectActionBlueprintParams, 'title' | 'filter'> {
  /** Unique, such as `my-plugin/import`. */
  id: string;
  Dialog: (props: ObjectActionDialogProps) => JSX.Element;
  /** Undefined if it is only for one object at a time. */
  BulkDialog?: (props: BulkObjectActionDialogProps) => JSX.Element;
}

/** @public */
export const objectActionDataRef = createExtensionDataRef<ObjectAction>().with({
  id: 'storage.object-action',
});

/**
 * Creates an action for objects in buckets: a button beside **Download** that opens a
 * dialog. With `bulkLoader` it is also for all that are selected. Without the storage plugin, it is not used. For an action that not everyone
 * may use, add `if` with its permission; the backend has to check it too.
 *
 * @public
 */
export const ObjectActionBlueprint = createExtensionBlueprint({
  kind: KIND,
  attachTo: { id: 'entity-content:storage/objects', input: 'actions' },
  output: [objectActionDataRef],
  dataRefs: { action: objectActionDataRef },
  *factory(params: ObjectActionBlueprintParams, { node }) {
    yield objectActionDataRef({
      id: node.spec.id.replace(`${KIND}:`, ''),
      title: params.title,
      filter: params.filter,
      Dialog: ExtensionBoundary.lazyComponent(node, params.loader),
      BulkDialog:
        params.bulkLoader &&
        ExtensionBoundary.lazyComponent(node, params.bulkLoader),
    });
  },
});
