import { useApi } from '@backstage/frontend-plugin-api';
import { EntityDisplayName } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Select,
  Text,
  TextAreaField,
} from '@backstage/ui';
import { ExemptionReason } from '@beverts312/backstage-plugin-security-common';
import { useState } from 'react';
import { securityApiRef } from '../api';
import {
  addDays,
  ExemptionSubject,
  RequestValues,
  toDateInput,
  toPeriod,
} from '../exemptions';
import { EXEMPTION_REASONS } from './format';
import { DateInput, messageOf } from './parts';

const DEFAULT_DAYS = 90;

/** Asks for an exemption, which an admin then decides about. */
export function RequestExemptionDialog(props: {
  subject: ExemptionSubject;
  /** The first day that can be chosen. Today, if left out. */
  startsFrom?: Date;
  onClose: () => void;
  onRequested: () => void;
}) {
  const { subject, startsFrom, onClose, onRequested } = props;
  const { entityRef, policy, vulnerability } = subject;
  const securityApi = useApi(securityApiRef);
  const [values, setValues] = useState<RequestValues>(() => {
    const start = startsFrom ?? new Date();
    return {
      comment: '',
      startsOn: toDateInput(start),
      endsOn: toDateInput(addDays(start, DEFAULT_DAYS)),
    };
  });
  const [error, setError] = useState<Error>();
  const [isBusy, setIsBusy] = useState(false);
  const { reason, comment, startsOn, endsOn } = values;
  const change = (changes: Partial<RequestValues>) =>
    setValues(current => ({ ...current, ...changes }));
  // An empty date is ''.
  const hasPeriod = startsOn !== '' && endsOn >= startsOn;

  const save = async () => {
    setIsBusy(true);
    setError(undefined);
    try {
      await securityApi.requestExemption({
        entityRef,
        ...(policy && { policyId: policy.id }),
        ...(vulnerability && { vulnerabilityId: vulnerability.id }),
        reason: reason!,
        comment: comment.trim(),
        ...toPeriod(values),
      });
      onClose();
      onRequested();
    } catch (e) {
      setError(e as Error);
      setIsBusy(false);
    }
  };

  return (
    <Dialog
      isOpen
      onOpenChange={open => !open && !isBusy && onClose()}
      width={520}
    >
      <DialogHeader>Request an exemption</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          <Text as="p">
            {policy
              ? `From "${policy.name}", with everything that fails it, on `
              : `For ${vulnerability?.id}, in every package that has it, on `}
            <EntityDisplayName entityRef={entityRef} hideIcon />. It counts once
            an admin has approved it.
          </Text>
          <Select
            label="Reason"
            isRequired
            placeholder="Choose a reason"
            options={Object.entries(EXEMPTION_REASONS).map(([id, label]) => ({
              id,
              label,
            }))}
            value={reason ?? null}
            onChange={key => change({ reason: key as ExemptionReason })}
          />
          <TextAreaField
            label="Why"
            description="What makes this acceptable for now, and what will happen before it ends."
            isRequired
            rows={3}
            maxLength={2000}
            value={comment}
            onChange={value => change({ comment: value })}
          />
          <Flex gap="3" style={{ flexWrap: 'wrap' }}>
            <DateInput
              label="First day"
              value={startsOn}
              onChange={value => change({ startsOn: value })}
            />
            <DateInput
              label="Last day"
              isInvalid={!hasPeriod}
              value={endsOn}
              onChange={value => change({ endsOn: value })}
            />
          </Flex>
          {!hasPeriod && (
            <Text variant="body-small" color="danger" role="alert">
              Choose a last day that isn't before the first
            </Text>
          )}
          {error && (
            <Alert
              status="danger"
              icon
              role="alert"
              title="Could not request the exemption"
              description={messageOf(error)}
            />
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button
          variant="primary"
          isPending={isBusy}
          isDisabled={!reason || !comment.trim() || !hasPeriod}
          onPress={save}
        >
          Request
        </Button>
        <Button variant="secondary" isDisabled={isBusy} onPress={onClose}>
          Cancel
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
