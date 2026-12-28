import { Flex, Text } from '@backstage/ui';
import { ExemptionList } from '@beverts312/backstage-plugin-security-common';
import { ReactNode } from 'react';
import { Loaded } from '../useLoad';
import { ExemptionsTable } from './ExemptionsTable';
import { loading, LoadError, Section } from './parts';

/** The exemptions of an entity that count now, or may later. */
export function ExemptionsSection(props: {
  exemptions: Loaded<ExemptionList>;
  withParts: boolean;
  onChanged: () => void;
}) {
  const { exemptions, withParts, onChanged } = props;
  const { value, error } = exemptions;
  let body: ReactNode = loading;
  if (error) {
    body = <LoadError error={error} what="the exemptions" />;
  } else if (value?.totalCount === 0) {
    body = <Text color="secondary">No exemptions, and no requests.</Text>;
  } else if (value) {
    body = (
      <Flex direction="column" gap="3">
        <ExemptionsTable
          exemptions={value.items}
          hideEntity={!withParts}
          onChanged={onChanged}
        />
        {value.totalCount > value.items.length && (
          <Text color="secondary">
            Only the first {value.items.length} of {value.totalCount} are shown.
          </Text>
        )}
      </Flex>
    );
  }
  return (
    <Section
      title="Exemptions"
      description="Failures and CVEs that are accepted for a while, and requests for that"
    >
      {body}
    </Section>
  );
}
