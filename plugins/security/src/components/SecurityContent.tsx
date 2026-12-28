import { stringifyEntityRef } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Alert, Flex, Text } from '@backstage/ui';
import { ScanStatus } from '@beverts312/backstage-plugin-security-common';
import { Posture } from '../posture';
import { usePosture } from '../usePosture';
import { FindingsSection } from './FindingsSection';
import { formatTime } from './format';
import { loading, LoadError, Section } from './parts';
import { PartsSection } from './PartsSection';
import { PoliciesSection } from './PoliciesSection';
import { SummaryRows } from './SecurityPostureCard';

function FailedScan({ scan }: { scan: ScanStatus }) {
  const { source, scope, failedAt, error, succeededAt } = scan;
  return (
    <Alert
      status="warning"
      icon
      title={`The last scan by ${source} (${scope}) failed on ${formatTime(
        failedAt!,
      )}`}
      description={
        <>
          {error && <Text as="p">{error}</Text>}
          <Text as="p">
            {succeededAt
              ? `Its results here are from ${formatTime(succeededAt)}.`
              : 'It never succeeded, so there are no results from it.'}
          </Text>
        </>
      }
    />
  );
}

function Loaded(props: { entityRef: string; posture: Posture }) {
  const { entityRef, posture } = props;
  const { own, application } = posture;
  // The first part is the application itself.
  const hasParts =
    application !== undefined &&
    (application.parts.length > 1 || application.hasHiddenParts);
  const { summary } = application ?? own;
  const isScanned = summary.lastScannedAt !== undefined;
  return (
    <Flex direction="column" gap="4">
      {own.scans
        .filter(({ failedAt }) => failedAt)
        .map(scan => (
          <FailedScan
            key={JSON.stringify([scan.source, scan.scope])}
            scan={scan}
          />
        ))}
      <Section
        title="Summary"
        description={hasParts && 'With its parts and what they depend on'}
      >
        <SummaryRows
          summary={summary}
          hasHiddenParts={application?.hasHiddenParts}
        />
      </Section>
      {hasParts && <PartsSection application={application} />}
      <PoliciesSection policies={own.policies} hasParts={hasParts} />
      <FindingsSection
        type="policy"
        entityRef={entityRef}
        withParts={hasParts}
        isScanned={isScanned}
      />
      <FindingsSection
        type="vulnerability"
        entityRef={entityRef}
        withParts={hasParts}
        isScanned={isScanned}
      />
    </Flex>
  );
}

/**
 * Entity page content with the policies, open findings and CVEs of an entity.
 * Those of a system or component include its parts.
 *
 * @public
 */
export function SecurityContent() {
  const { entity } = useEntity();
  const entityRef = stringifyEntityRef(entity);
  const result = usePosture();
  switch (result?.status) {
    case 'loaded':
      // Starts over for another entity, such as on the first page of findings.
      return (
        <Loaded
          key={entityRef}
          entityRef={entityRef}
          posture={result.posture}
        />
      );
    case 'failed':
      return <LoadError error={result.error} what="how it does on policies" />;
    case 'hidden':
      // Only if the backend was too slow to leave the tab out.
      return (
        <Alert
          status="info"
          icon
          title="Nothing to show"
          description="No policies apply to this entity, or you may not see how it does on them."
        />
      );
    default:
      return loading;
  }
}
