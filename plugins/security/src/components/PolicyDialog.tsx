import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import {
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Link,
  Text,
} from '@backstage/ui';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Exemption,
  PolicyCheckResult,
  PolicyPosture,
  PolicyResultStatus,
  securityExemptionRequestPermission,
} from '@beverts312/backstage-plugin-security-common';
import { useCallback } from 'react';
import { securityApiRef } from '../api';
import { policyRouteRef } from '../routes';
import { useLoad } from '../useLoad';
import { EXEMPTION_STATES, formatDate, formatTime } from './format';
import { Heading, PolicyTexts } from './PolicyTexts';
import { loading, LoadError, SeverityLabel, StatusLabel } from './parts';

const RESULTS: Record<PolicyResultStatus, string> = {
  pass: 'passed',
  fail: 'failed',
  error: 'could not be checked',
};

function Check({ check }: { check: PolicyCheckResult }) {
  const { source, scope, result, message, checkedAt, openFindings } = check;
  return (
    <li>
      <Text as="p">
        {source} ({scope}): {RESULTS[result]} on {formatTime(checkedAt)}
        {openFindings > 1 && `, with ${openFindings} open findings`}
      </Text>
      {message && (
        <Text as="p" variant="body-small" color="secondary">
          {message}
        </Text>
      )}
    </li>
  );
}

/** What a policy requires, how to fix it, and who checked it here and when. */
export function PolicyDialog(props: {
  entityRef: string;
  item: PolicyPosture;
  /** The one that counts now, or may later. */
  exemption?: Exemption;
  onClose: () => void;
  /** To request an exemption. */
  onRequest: () => void;
}) {
  const { entityRef, item, exemption, onClose, onRequest } = props;
  const { id, name, category, severity } = item.policy;
  const securityApi = useApi(securityApiRef);
  const { allowed: canRequest } = usePermission({
    permission: securityExemptionRequestPermission,
    resourceRef: entityRef,
  });
  const policyRoute = useRouteRef(policyRouteRef);
  const { value: policy, error } = useLoad(
    useCallback(() => securityApi.getPolicy(id), [securityApi, id]),
  );
  return (
    <Dialog isOpen onOpenChange={open => !open && onClose()} width={640}>
      <DialogHeader>{name}</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          <Flex gap="4" style={{ flexWrap: 'wrap' }}>
            <StatusLabel value={item.status} />
            <SeverityLabel value={severity} />
            <Text color="secondary">
              {id} · {category}
            </Text>
          </Flex>
          {exemption && (
            <div>
              <Heading>Exemption</Heading>
              <Text as="p">
                {EXEMPTION_STATES[exemption.state].label}, until{' '}
                {formatDate(exemption.endsAt)}
              </Text>
            </div>
          )}
          <div>
            <Heading>Checks</Heading>
            {item.checks.length ? (
              <ul style={{ margin: 0, paddingInlineStart: 20 }}>
                {item.checks.map(check => (
                  <Check
                    key={JSON.stringify([check.source, check.scope])}
                    check={check}
                  />
                ))}
              </ul>
            ) : (
              <Text as="p">No scan has a result for this policy yet.</Text>
            )}
          </div>
          {error && <LoadError error={error} what="the policy" />}
          {!error && !policy && loading}
          {policy && <PolicyTexts content={policy} />}
          {policy && policyRoute && (
            <Link href={policyRoute({ policyId: id })}>Open the policy</Link>
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        {canRequest && item.status === 'fail' && !exemption && (
          <Button variant="primary" onPress={onRequest}>
            Request an exemption
          </Button>
        )}
        <Button variant="secondary" slot="close">
          Close
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
