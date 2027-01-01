import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Text } from '@backstage/ui';
import { Period } from '@beverts312/backstage-plugin-contacts-common';
import { describePeriod } from '../relationshipLabels';

/** A link to a company, and what it was when. */
export function CompanyPeriod(
  props: Period & { company: string; role?: string; isSmall?: boolean },
) {
  const more = [props.role, describePeriod(props)].filter(Boolean);
  return (
    <Text variant={props.isSmall ? 'body-small' : undefined}>
      <EntityRefLink entityRef={props.company} hideIcon />
      {more.length > 0 && (
        <Text variant="body-small" color="secondary">
          {' '}
          · {more.join(' · ')}
        </Text>
      )}
    </Text>
  );
}
