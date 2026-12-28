import { useApi } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Text,
  TextAreaField,
} from '@backstage/ui';
import {
  DecideExemptionRequest,
  Exemption,
  ExemptionStep,
  securityExemptionApprovePermission,
  securityExemptionRequestPermission,
} from '@beverts312/backstage-plugin-security-common';
import { useState } from 'react';
import { securityApiRef } from '../api';
import {
  EXEMPTION_REASONS,
  EXEMPTION_STATES,
  formatDate,
  formatTime,
} from './format';
import { messageOf, Rows } from './parts';
import { Heading } from './PolicyTexts';
import { VulnerabilityLink } from './VulnerabilityLink';

type Decision = DecideExemptionRequest['decision'];

const STEPS: Record<ExemptionStep['action'], string> = {
  request: 'Requested',
  approve: 'Approved',
  reject: 'Rejected',
  revoke: 'Revoked',
};

const DECISIONS: Record<Decision, string> = {
  approve: 'Approve',
  reject: 'Reject',
  revoke: 'Revoke',
};

/** What an admin can do with it now. */
function decisionsFor({ state }: Exemption): Decision[] {
  switch (state) {
    case 'requested':
      return ['approve', 'reject'];
    case 'scheduled':
    case 'active':
      return ['revoke'];
    default:
      return [];
  }
}

export const nameOf = ({ policy, vulnerability }: Exemption) =>
  policy?.name ?? vulnerability?.id ?? '';

/** An exemption with who did what and why. Admins can decide about it here. */
export function ExemptionDialog(props: {
  exemption: Exemption;
  onClose: () => void;
  onChanged: () => void;
  /** To request the next one. */
  onExtend: () => void;
}) {
  const { exemption, onClose, onChanged, onExtend } = props;
  const { id, entityRef, policy, vulnerability, state, steps } = exemption;
  const securityApi = useApi(securityApiRef);
  const { allowed: canDecide } = usePermission({
    permission: securityExemptionApprovePermission,
  });
  const { allowed: canRequest } = usePermission({
    permission: securityExemptionRequestPermission,
    resourceRef: entityRef,
  });
  const [comment, setComment] = useState('');
  const [error, setError] = useState<Error>();
  const [busy, setBusy] = useState<Decision>();
  const decisions = canDecide ? decisionsFor(exemption) : [];

  const decide = async (decision: Decision) => {
    setBusy(decision);
    setError(undefined);
    try {
      await securityApi.decideExemption(id, {
        decision,
        comment: comment.trim(),
      });
      onClose();
      onChanged();
    } catch (e) {
      setError(e as Error);
      setBusy(undefined);
    }
  };

  return (
    <Dialog
      isOpen
      onOpenChange={open => !open && !busy && onClose()}
      width={600}
    >
      <DialogHeader>{`Exemption: ${nameOf(exemption)}`}</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          <Rows
            rows={[
              ['State', EXEMPTION_STATES[state].label],
              ['Policy', policy?.id],
              [
                'CVE',
                vulnerability && <VulnerabilityLink id={vulnerability.id} />,
              ],
              ['About', vulnerability?.summary],
              ['Entity', <EntityRefLink entityRef={entityRef} />],
              ['Reason', EXEMPTION_REASONS[exemption.reason]],
              ['First day', formatDate(exemption.startsAt)],
              ['Last day', formatDate(exemption.endsAt)],
            ]}
          />
          <div>
            <Heading>History</Heading>
            <ul style={{ margin: 0, paddingInlineStart: 20 }}>
              {steps.map(step => (
                <li key={step.action}>
                  <Text as="p">
                    {STEPS[step.action]} by{' '}
                    <EntityRefLink entityRef={step.authorRef} /> on{' '}
                    {formatTime(step.createdAt)}
                  </Text>
                  <Text
                    as="p"
                    variant="body-small"
                    color="secondary"
                    style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
                  >
                    {step.comment}
                  </Text>
                </li>
              ))}
            </ul>
          </div>
          {decisions.length > 0 && (
            <TextAreaField
              label="Why"
              description={`Needed to ${decisions.join(
                ' or ',
              )} it. Everyone who can see the exemption can read it.`}
              isRequired
              rows={2}
              maxLength={2000}
              value={comment}
              onChange={setComment}
            />
          )}
          {error && (
            <Alert
              status="danger"
              icon
              role="alert"
              title="Could not save the decision"
              description={messageOf(error)}
            />
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        {decisions.map(decision => (
          <Button
            key={decision}
            variant={decision === 'approve' ? 'primary' : 'secondary'}
            isPending={busy === decision}
            isDisabled={!comment.trim() || (busy && busy !== decision)}
            onPress={() => decide(decision)}
          >
            {DECISIONS[decision]}
          </Button>
        ))}
        {canRequest && state === 'active' && (
          <Button
            variant="secondary"
            isDisabled={Boolean(busy)}
            onPress={onExtend}
          >
            Request an extension
          </Button>
        )}
        <Button
          variant="secondary"
          isDisabled={Boolean(busy)}
          onPress={onClose}
        >
          {decisions.length ? 'Cancel' : 'Done'}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
