import { useApi } from '@backstage/frontend-plugin-api';
import {
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Text,
} from '@backstage/ui';
import { useState } from 'react';
import { ringApiRef } from '../api';
import { RingError } from './RingError';

/** Asks before the account is forgotten. */
export function UnlinkDialog({ onClose }: { onClose: () => void }) {
  const api = useApi(ringApiRef);
  const [error, setError] = useState<Error>();
  const [isBusy, setIsBusy] = useState(false);

  const unlink = async () => {
    setIsBusy(true);
    setError(undefined);
    try {
      await api.unlink();
      onClose();
    } catch (e) {
      setError(e as Error);
      setIsBusy(false);
    }
  };

  return (
    <Dialog
      isOpen
      onOpenChange={open => !open && !isBusy && onClose()}
      width={480}
    >
      <DialogHeader>Unlink the Ring account?</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          <Text as="p">
            Backstage forgets the account and its tokens, and what was seen in
            its events. If you link it again, only what is recorded after that
            can be seen. Doorbells and cameras in the catalog stay there.
          </Text>
          <Text as="p">
            Ring doesn't let Backstage remove your private app from the account.
            To do that, remove it at Ring too.
          </Text>
          {error && (
            <RingError error={error} title="Could not unlink the account" />
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button
          variant="primary"
          destructive
          isPending={isBusy}
          onPress={unlink}
        >
          Unlink
        </Button>
        <Button variant="secondary" isDisabled={isBusy} onPress={onClose}>
          Cancel
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
