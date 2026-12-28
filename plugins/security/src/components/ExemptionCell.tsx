import { usePermission } from '@backstage/plugin-permission-react';
import { Button, Text } from '@backstage/ui';
import {
  Exemption,
  Finding,
  securityExemptionRequestPermission,
} from '@beverts312/backstage-plugin-security-common';
import { useState } from 'react';
import { findExemption } from '../exemptions';
import { formatDate } from './format';
import { RequestExemptionDialog } from './RequestExemptionDialog';

/** Whether a finding is exempt. If not, those who may can ask for it. */
export function ExemptionCell(props: {
  finding: Finding;
  exemptions: Exemption[];
  onRequested: () => void;
}) {
  const { finding, exemptions, onRequested } = props;
  const { entityRef, policy, vulnerability, exemptUntil } = finding;
  const [isOpen, setIsOpen] = useState(false);
  const { allowed: canRequest } = usePermission({
    permission: securityExemptionRequestPermission,
    resourceRef: entityRef,
  });
  if (exemptUntil) {
    return <Text color="info">Exempt until {formatDate(exemptUntil)}</Text>;
  }
  const exemption = findExemption(exemptions, finding);
  if (exemption) {
    return (
      <Text>
        {exemption.state === 'scheduled'
          ? `From ${formatDate(exemption.startsAt)}`
          : 'Requested'}
      </Text>
    );
  }
  if (!canRequest) {
    return <Text color="secondary">None</Text>;
  }
  return (
    <>
      <Button
        variant="secondary"
        size="small"
        aria-label={`Request an exemption for ${
          policy?.name ?? vulnerability?.id
        }`}
        onPress={() => setIsOpen(true)}
      >
        Request
      </Button>
      {isOpen && (
        <RequestExemptionDialog
          subject={finding}
          onClose={() => setIsOpen(false)}
          onRequested={onRequested}
        />
      )}
    </>
  );
}
