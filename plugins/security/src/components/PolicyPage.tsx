import { Content } from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import { ButtonLink, Flex, Link, Text } from '@backstage/ui';
import {
  Policy,
  securityPolicyManagePermission,
} from '@beverts312/backstage-plugin-security-common';
import { useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { securityApiRef } from '../api';
import { editPolicyRouteRef, policiesRouteRef } from '../routes';
import { useLoad } from '../useLoad';
import { formatTarget, STATES } from './format';
import { loading, LoadError, Rows, Section, SeverityLabel } from './parts';
import { PolicyControls } from './PolicyControls';
import { PolicyFailures } from './PolicyFailures';
import { PolicyHistory } from './PolicyHistory';
import { PolicyStateButtons } from './PolicyStateButtons';
import { PolicyTexts } from './PolicyTexts';

function PolicyDetails(props: { policy: Policy; onChanged: () => void }) {
  const { policy, onChanged } = props;
  const { id, name, category, severity, targets, aliases, state } = policy;
  const editRoute = useRouteRef(editPolicyRouteRef);
  const { allowed: canManage } = usePermission({
    permission: securityPolicyManagePermission,
  });
  return (
    <>
      <Flex
        justify="between"
        align="center"
        gap="3"
        style={{ flexWrap: 'wrap' }}
      >
        <Text as="h2" variant="title-small">
          {name}
        </Text>
        {canManage && (
          <Flex gap="2" style={{ flexWrap: 'wrap' }}>
            <PolicyStateButtons policy={policy} onChanged={onChanged} />
            {state !== 'retired' && (
              <ButtonLink
                variant="primary"
                href={editRoute?.({ policyId: id })}
              >
                Edit
              </ButtonLink>
            )}
          </Flex>
        )}
      </Flex>
      <Section title="About">
        <Flex direction="column" gap="4">
          <Rows
            rows={[
              ['ID', id],
              ['State', STATES[state].label],
              ['Severity', <SeverityLabel value={severity} />],
              ['Category', category],
              ['Applies to', targets.map(formatTarget).join(', ')],
              ['Scanner IDs', aliases.join(', ') || undefined],
            ]}
          />
          <PolicyTexts content={policy} />
        </Flex>
      </Section>
      <PolicyControls policyId={id} />
      <PolicyFailures policy={policy} />
      <PolicyHistory key={policy.revision} policyId={id} />
    </>
  );
}

/** `/security/policies/{id}`: everything about one policy. */
export function PolicyPage() {
  const { policyId = '' } = useParams();
  const securityApi = useApi(securityApiRef);
  const policiesRoute = useRouteRef(policiesRouteRef);
  const { value, error, reload } = useLoad(
    useCallback(() => securityApi.getPolicy(policyId), [securityApi, policyId]),
  );
  return (
    <Content>
      <Flex direction="column" gap="4">
        <Link href={policiesRoute?.()}>All policies</Link>
        {error && <LoadError error={error} what="the policy" />}
        {!error && !value && loading}
        {value && <PolicyDetails policy={value} onChanged={reload} />}
      </Flex>
    </Content>
  );
}
