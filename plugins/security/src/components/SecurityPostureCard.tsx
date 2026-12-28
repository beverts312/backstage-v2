import { useRouteRef } from '@backstage/frontend-plugin-api';
import {
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Flex,
  Link,
  Text,
} from '@backstage/ui';
import { PostureSummary } from '@beverts312/backstage-plugin-security-common';
import { ReactNode } from 'react';
import { securityContentRouteRef } from '../routes';
import { usePosture } from '../usePosture';
import { formatSeverities, formatTime, formatVulnerabilities } from './format';
import { ComplianceLabel, LoadError, Rows } from './parts';

/** The policies that can't be said to pass or fail, if any. */
function notKnown({ error, stale, notEvaluated }: PostureSummary['policies']) {
  const parts = [
    error && `${error} could not be checked`,
    stale && `${stale} out of date`,
    notEvaluated && `${notEvaluated} not evaluated`,
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : undefined;
}

/** What an entity or application adds up to. */
export function SummaryRows(props: {
  summary: PostureSummary;
  hasHiddenParts?: boolean;
}) {
  const { summary, hasHiddenParts } = props;
  const { compliance, policies, failing } = summary;
  const hasPolicies = Object.values(policies).some(count => count > 0);
  const rows: Array<[string, ReactNode]> = [
    ['Compliance', <ComplianceLabel value={compliance} />],
    ['Failing policies', hasPolicies ? formatSeverities(failing) : undefined],
    ['Not known', notKnown(policies)],
    ['Exempt', policies.exempt || undefined],
    ['Passing', hasPolicies ? policies.pass : undefined],
    ['CVEs', formatVulnerabilities(summary)],
    [
      'Last scan',
      summary.lastScannedAt
        ? formatTime(summary.lastScannedAt)
        : 'None that succeeded',
    ],
    ['Hidden', hasHiddenParts ? 'Some parts, not counted here' : undefined],
  ];
  return <Rows rows={rows} />;
}

/**
 * Entity page card that says whether an entity is compliant, with what fails
 * and its CVEs in numbers. Those of a system or component include its parts.
 * Renders nothing if there is nothing to show to this user.
 *
 * @public
 */
export function SecurityPostureCard() {
  const { result } = usePosture();
  const tabLink = useRouteRef(securityContentRouteRef);
  if (!result || result.status === 'hidden') {
    return null;
  }
  const hasParts =
    result.status === 'loaded' &&
    result.posture.application &&
    (result.posture.application.parts.length > 1 ||
      result.posture.application.hasHiddenParts);
  return (
    <Card role="region" aria-label="Security">
      <CardHeader>
        <Flex direction="column" gap="1">
          <Text as="h3" variant="title-x-small">
            Security
          </Text>
          {hasParts && (
            <Text variant="body-small" color="secondary">
              With its parts and what they depend on
            </Text>
          )}
        </Flex>
      </CardHeader>
      <CardBody>
        {result.status === 'failed' ? (
          <LoadError error={result.error} what="how it does on policies" />
        ) : (
          <SummaryRows
            summary={(result.posture.application ?? result.posture.own).summary}
            hasHiddenParts={result.posture.application?.hasHiddenParts}
          />
        )}
      </CardBody>
      {tabLink && (
        <CardFooter>
          <Link href={tabLink()}>Policies, findings and CVEs</Link>
        </CardFooter>
      )}
    </Card>
  );
}
