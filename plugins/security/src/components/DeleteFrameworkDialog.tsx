import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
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
import { Framework } from '@beverts312/backstage-plugin-security-common';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { securityApiRef } from '../api';
import { frameworksRouteRef } from '../routes';
import { countOf } from './format';
import { messageOf } from './parts';

/** Asks before deleting a framework, and then goes to the others. */
export function DeleteFrameworkDialog(props: {
  framework: Framework;
  onClose: () => void;
}) {
  const { framework, onClose } = props;
  const { id, name, controls, revision } = framework;
  const securityApi = useApi(securityApiRef);
  const navigate = useNavigate();
  const frameworksRoute = useRouteRef(frameworksRouteRef);
  const [error, setError] = useState<Error>();
  const [isBusy, setIsBusy] = useState(false);

  const remove = async () => {
    setIsBusy(true);
    setError(undefined);
    try {
      await securityApi.deleteFramework(id, revision);
      navigate(frameworksRoute!());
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
      <DialogHeader>{`Delete "${name}"?`}</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          <Text as="p">
            {`This deletes its ${countOf(
              controls.length,
              'control',
              'controls',
            )} and which policies support them, and can't be undone. The policies and their results stay.`}
          </Text>
          {error && (
            <Alert
              status="danger"
              icon
              role="alert"
              title="Could not delete the framework"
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
