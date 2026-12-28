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
import {
  Policy,
  POLICY_STATE_CHANGES,
  PolicyState,
} from '@beverts312/backstage-plugin-security-common';
import { useState } from 'react';
import { securityApiRef } from '../api';
import { messageOf } from './parts';

/** Changing to a state. Nothing can become a draft again. */
const CHANGES: Record<
  Exclude<PolicyState, 'draft'>,
  { label: string; means: string }
> = {
  enabled: {
    label: 'Enable',
    means:
      'It counts for compliance: entities that it applies to and that fail it are not compliant.',
  },
  disabled: {
    label: 'Disable',
    means:
      "It doesn't count for compliance. Scanners can still report results for it.",
  },
  retired: {
    label: 'Retire',
    means:
      "It is no longer used: it takes no new results and can't be edited. Its history stays, and you can bring it back later.",
  },
};

function StateDialog(props: {
  policy: Policy;
  state: keyof typeof CHANGES;
  label: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { policy, state, label, onClose, onChanged } = props;
  const securityApi = useApi(securityApiRef);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<Error>();
  const [isBusy, setIsBusy] = useState(false);

  const save = async () => {
    setIsBusy(true);
    setError(undefined);
    try {
      await securityApi.changePolicyState(policy.id, {
        state,
        baseRevision: policy.revision,
        ...(comment.trim() && { comment: comment.trim() }),
      });
      onClose();
      onChanged();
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
      <DialogHeader>{`${label} "${policy.name}"?`}</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          <Text as="p">{CHANGES[state].means}</Text>
          <TextField
            label="Why"
            description="Optional. Shown in the history."
            maxLength={2000}
            value={comment}
            onChange={setComment}
          />
          {error && (
            <Alert
              status="danger"
              icon
              role="alert"
              title="Could not change the policy"
              description={messageOf(error)}
            />
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button variant="primary" isPending={isBusy} onPress={save}>
          {label}
        </Button>
        <Button variant="secondary" isDisabled={isBusy} onPress={onClose}>
          Cancel
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

/** A button for each state that the policy can change to. */
export function PolicyStateButtons(props: {
  policy: Policy;
  onChanged: () => void;
}) {
  const { policy, onChanged } = props;
  const [chosen, setChosen] = useState<keyof typeof CHANGES>();
  const labelOf = (state: keyof typeof CHANGES) =>
    policy.state === 'retired' ? 'Bring back' : CHANGES[state].label;
  const states = POLICY_STATE_CHANGES[policy.state].filter(
    (state): state is keyof typeof CHANGES => state !== 'draft',
  );
  return (
    <>
      {states.map(state => (
        <Button
          key={state}
          variant="secondary"
          onPress={() => setChosen(state)}
        >
          {labelOf(state)}
        </Button>
      ))}
      {chosen && (
        <StateDialog
          policy={policy}
          state={chosen}
          label={labelOf(chosen)}
          onClose={() => setChosen(undefined)}
          onChanged={onChanged}
        />
      )}
    </>
  );
}
