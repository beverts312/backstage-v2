import { Entity } from '@backstage/catalog-model';
import {
  createExtensionBlueprint,
  createExtensionDataRef,
  ExtensionBoundary,
} from '@backstage/frontend-plugin-api';

const KIND = 'storage-folder-action';

/** @public */
export interface FolderActionDialogProps {
  /** The bucket or file system. */
  entity: Entity;
  /** The open folder. Empty for all of the bucket, or else ends in `/`. */
  folder: string;
  onClose: () => void;
}

/** @public */
export interface FolderActionBlueprintParams {
  /** The text of its button, such as `Scan for media`. */
  title: string;
  /** Gets the dialog that opens with the button. It is there while it is open. */
  loader: () => Promise<(props: FolderActionDialogProps) => JSX.Element>;
}

/** An action, as the storage plugin gets it. @public */
export interface FolderAction
  extends Pick<FolderActionBlueprintParams, 'title'> {
  /** Unique, such as `my-plugin/scan`. */
  id: string;
  Dialog: (props: FolderActionDialogProps) => JSX.Element;
}

/** @public */
export const folderActionDataRef = createExtensionDataRef<FolderAction>().with({
  id: 'storage.folder-action',
});

/**
 * Creates an action for the open folder of a bucket: a button beside **Refresh** that opens
 * a dialog. Without the storage plugin, it is not used. For an action that not everyone may
 * use, add `if` with its permission; the backend has to check it too.
 *
 * @public
 */
export const FolderActionBlueprint = createExtensionBlueprint({
  kind: KIND,
  attachTo: { id: 'entity-content:storage/objects', input: 'folderActions' },
  output: [folderActionDataRef],
  dataRefs: { action: folderActionDataRef },
  *factory(params: FolderActionBlueprintParams, { node }) {
    yield folderActionDataRef({
      id: node.spec.id.replace(`${KIND}:`, ''),
      title: params.title,
      Dialog: ExtensionBoundary.lazyComponent(node, params.loader),
    });
  },
});
