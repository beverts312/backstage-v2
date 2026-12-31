import { stringifyEntityRef } from '@backstage/catalog-model';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Text,
} from '@backstage/ui';
import { FolderActionDialogProps } from '@beverts312/backstage-plugin-storage-react';
import { messageOf } from '../EditAsset/useSave';
import { useStartScan } from './useStartScan';

/** Starts a scan of the folder that is open in the object browser. */
export function ScanFolderDialog(props: FolderActionDialogProps) {
  const { entity, folder, onClose } = props;
  const { start, starting, error } = useStartScan();
  return (
    <Dialog isOpen onOpenChange={isOpen => !isOpen && onClose()} width={480}>
      <DialogHeader>Scan for media</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="3">
          <Text as="p" style={{ overflowWrap: 'anywhere' }}>
            This looks for videos, audio files and images that aren't in the
            library yet, in{' '}
            <strong>
              {folder || (entity.metadata.title ?? entity.metadata.name)}
            </strong>{' '}
            and all folders in it. You can then choose which ones to import.
          </Text>
          {error && (
            <Alert
              status="danger"
              icon
              role="alert"
              title="The scan could not start"
              description={messageOf(error)}
            />
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onPress={onClose}>
          Cancel
        </Button>
        <Button
          isPending={starting !== undefined}
          onPress={() => start(stringifyEntityRef(entity), folder)}
        >
          Scan
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
