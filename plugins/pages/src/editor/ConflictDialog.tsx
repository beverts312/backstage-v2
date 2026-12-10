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

/**
 * Shown when someone else saved the page while the user was editing it.
 * Either choice keeps both versions in the page's history.
 */
export const ConflictDialog = ({
  isOpen,
  onOpenChange,
  onKeepMine,
  onTakeTheirs,
}: {
  isOpen: boolean;
  /**
   * Closing without a choice leaves autosave paused, so the user can copy
   * their changes before deciding.
   */
  onOpenChange: (open: boolean) => void;
  onKeepMine: () => Promise<void>;
  onTakeTheirs: () => Promise<void>;
}) => {
  const [busy, setBusy] = useState<'mine' | 'theirs'>();
  const [error, setError] = useState<Error>();

  const resolve = async (
    choice: 'mine' | 'theirs',
    action: () => Promise<void>,
  ) => {
    setBusy(choice);
    setError(undefined);
    try {
      await action();
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable={false}
      width={520}
    >
      <DialogHeader>This page was changed by someone else</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          <Text>
            Someone saved this page after you started editing, so your latest
            changes were not saved. You can save your version over theirs, or
            drop your changes and continue from their version. Their version
            stays in the page's history either way.
          </Text>
          {error && (
            <Alert
              status="danger"
              title={`Something went wrong: ${error.message}`}
            />
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button
          variant="secondary"
          isDisabled={busy !== undefined}
          isPending={busy === 'theirs'}
          onPress={() => resolve('theirs', onTakeTheirs)}
        >
          Use their version
        </Button>
        <Button
          isDisabled={busy !== undefined}
          isPending={busy === 'mine'}
          onPress={() => resolve('mine', onKeepMine)}
        >
          Keep my changes
        </Button>
      </DialogFooter>
    </Dialog>
  );
};
