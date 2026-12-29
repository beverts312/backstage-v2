import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { Link, Text } from '@backstage/ui';
import { useCallback } from 'react';
import { securityApiRef } from '../api';
import { frameworkRouteRef } from '../routes';
import { useLoad } from '../useLoad';
import { loading, LoadError, Section } from './parts';

/** The controls of frameworks that a policy supports. */
export function PolicyControls({ policyId }: { policyId: string }) {
  const securityApi = useApi(securityApiRef);
  const frameworkRoute = useRouteRef(frameworkRouteRef);
  const { value, error } = useLoad(
    useCallback(
      () => securityApi.listPolicyControls(policyId),
      [securityApi, policyId],
    ),
  );
  return (
    <Section
      title="Controls"
      description="Of frameworks, that this policy supports"
    >
      {error && <LoadError error={error} what="the controls" />}
      {!error && !value && loading}
      {value?.length === 0 && <Text color="secondary">None.</Text>}
      {value && value.length > 0 && (
        <ul style={{ margin: 0, paddingInlineStart: 20 }}>
          {value.map(
            ({
              frameworkId,
              frameworkName,
              frameworkVersion,
              controlId,
              controlName,
            }) => (
              <li key={JSON.stringify([frameworkId, controlId])}>
                <Text>
                  <Link href={frameworkRoute?.({ frameworkId })}>
                    {[frameworkName, frameworkVersion]
                      .filter(Boolean)
                      .join(' ')}
                  </Link>{' '}
                  {controlId}: {controlName}
                </Text>
              </li>
            ),
          )}
        </ul>
      )}
    </Section>
  );
}
