import { ResponseError } from '@backstage/errors';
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
  TextField,
} from '@backstage/ui';
import { isUsableKey } from '@beverts312/backstage-plugin-storage-common';
import { useState } from 'react';
import { BucketName, storageApiRef } from '../api';
import { formatSize, messageOf } from './format';

/** Asks for the name of a file, uploads it, and asks before it replaces an object. */
export function UploadDialog(props: {
  bucket: BucketName;
  folder: string;
  file: File;
  maxBytes: number;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const { bucket, folder, file, maxBytes, onClose, onUploaded } = props;
  const storageApi = useApi(storageApiRef);
  const [name, setName] = useState(file.name);
  const [error, setError] = useState<Error>();
  const [isBusy, setIsBusy] = useState(false);
  /** The name that there already is an object with. */
  const [taken, setTaken] = useState<string>();

  const isTooLarge = file.size > maxBytes;
  const isTaken = taken === name;
  const upload = async () => {
    setIsBusy(true);
    setError(undefined);
    try {
      await storageApi.uploadObject(bucket, `${folder}${name}`, file, {
        overwrite: isTaken,
      });
      onUploaded();
    } catch (e) {
      if (ResponseError.is(e) && e.statusCode === 409) {
        setTaken(name);
      } else {
        setError(e as Error);
      }
      setIsBusy(false);
    }
  };

  return (
    <Dialog isOpen onOpenChange={open => !open && !isBusy && onClose()}>
      <DialogHeader>Upload a file</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          <TextField
            label="Name"
            description={`In ${
              folder || 'the top folder'
            }. Use / to put it in a folder below that.`}
            value={name}
            onChange={setName}
            isDisabled={isBusy}
          />
          <Text color="secondary">{formatSize(file.size)}</Text>
          {isTooLarge && (
            <Alert
              status="danger"
              icon
              role="alert"
              title="The file is too large"
              description={`The limit is ${formatSize(maxBytes)}.`}
            />
          )}
          {isTaken && (
            <Alert
              status="warning"
              icon
              role="alert"
              title={`There already is a file named ${name}`}
              description="Replacing it can't be undone, unless the bucket keeps old versions."
            />
          )}
          {error && (
            <Alert
              status="danger"
              icon
              role="alert"
              title="Could not upload the file"
              description={messageOf(error)}
            />
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button
          variant="primary"
          destructive={isTaken}
          isPending={isBusy}
          isDisabled={isTooLarge || !isUsableKey(`${folder}${name}`)}
          onPress={upload}
        >
          {isTaken ? 'Replace' : 'Upload'}
        </Button>
        <Button variant="secondary" isDisabled={isBusy} onPress={onClose}>
          Cancel
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
