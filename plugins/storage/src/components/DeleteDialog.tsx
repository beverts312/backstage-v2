import { useApi } from '@backstage/frontend-plugin-api';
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
import { useState } from 'react';
import { BucketName, storageApiRef } from '../api';
import { messageOf } from './format';

/** Asks before it deletes an object. */
export function DeleteDialog(props: {
  bucket: BucketName;
  objectKey: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { bucket, objectKey, onClose, onDeleted } = props;
  const storageApi = useApi(storageApiRef);
  const [error, setError] = useState<Error>();
  const [isBusy, setIsBusy] = useState(false);

  const remove = async () => {
    setIsBusy(true);
    setError(undefined);
    try {
      await storageApi.deleteObject(bucket, objectKey);
      onDeleted();
    } catch (e) {
      setError(e as Error);
      setIsBusy(false);
    }
  };

  return (
    <Dialog isOpen onOpenChange={open => !open && !isBusy && onClose()}>
      <DialogHeader>Delete this file?</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          <Text as="p" weight="bold" style={{ overflowWrap: 'anywhere' }}>
            {objectKey}
          </Text>
          <Text as="p">
            This can't be undone, unless the bucket keeps old versions.
          </Text>
          {error && (
            <Alert
              status="danger"
              icon
              role="alert"
              title="Could not delete the file"
              description={messageOf(error)}
            />
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button
          variant="primary"
          destructive
          isPending={isBusy}
          onPress={remove}
        >
          Delete
        </Button>
        <Button variant="secondary" isDisabled={isBusy} onPress={onClose}>
          Cancel
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
