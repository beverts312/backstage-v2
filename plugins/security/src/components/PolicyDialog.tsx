import { MarkdownContent } from '@backstage/core-components';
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
import {
  PolicyCheckResult,
  PolicyPosture,
  PolicyResultStatus,
} from '@beverts312/backstage-plugin-security-common';
import { useCallback } from 'react';
import { securityApiRef } from '../api';
import { useLoad } from '../useLoad';
import { formatTime } from './format';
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

function Heading({ children }: { children: string }) {
  return (
    <Text as="h3" variant="body-medium" weight="bold">
      {children}
    </Text>
  );
}

/** What a policy requires, how to fix it, and who checked it here and when. */
export function PolicyDialog(props: {
  item: PolicyPosture;
  onClose: () => void;
}) {
  const { item, onClose } = props;
  const { id, name, category, severity } = item.policy;
  const securityApi = useApi(securityApiRef);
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
          {policy?.description && (
            <div>
              <Heading>What it requires</Heading>
              <MarkdownContent content={policy.description} />
            </div>
          )}
          {policy?.remediation && (
            <div>
              <Heading>How to fix it</Heading>
              <MarkdownContent content={policy.remediation} />
            </div>
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" slot="close">
          Close
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
