import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  CATALOG_FILTER_EXISTS,
  catalogApiRef,
  EntityRefLink,
} from '@backstage/plugin-catalog-react';
import { Alert, Badge, Flex, Skeleton, Text } from '@backstage/ui';
import {
  Birthday,
  CONTACTS_NAMESPACE,
  getBirthday,
} from '@beverts312/backstage-plugin-contacts-common';
import { RiCake2Line } from '@remixicon/react';
import useAsync from 'react-use/esm/useAsync';
import { getShownDetails } from '../filters';
import { formatDate } from '../formatDate';
import { nameOf } from '../nameOf';

/** When it is, and the age they turn then if that is known. */
function describe({ month, day, daysUntil, age }: Birthday) {
  const parts = [formatDate({ month, day })];
  if (daysUntil === 1) {
    parts.push('tomorrow');
  } else if (daysUntil > 1) {
    parts.push(`in ${daysUntil} days`);
  }
  if (age !== undefined) {
    // On the day itself they already are.
    parts.push(`turns ${daysUntil === 0 ? age : age + 1}`);
  }
  return parts.join(' · ');
}

/** The next birthdays first, and by name on the same day. */
function getUpcoming(people: Entity[], days: number) {
  return people
    .flatMap(person => {
      const date = getShownDetails(person)?.birthday;
      const birthday = date && getBirthday(date);
      return birthday && birthday.daysUntil <= days
        ? [{ person, birthday, name: nameOf(person) }]
        : [];
    })
    .sort(
      (a, b) =>
        a.birthday.daysUntil - b.birthday.daysUntil ||
        a.name.localeCompare(b.name),
    );
}

/**
 * The next birthdays of contacts and of users in the namespace `default`. The
 * catalog only gives those that the user may see, and nothing here says that there
 * could be others.
 */
export function UpcomingBirthdays(props: {
  /** How many to show at most. */
  count: number;
  /** How many days ahead to look. */
  days: number;
}) {
  const { count, days } = props;
  const catalogApi = useApi(catalogApiRef);
  const { value: people, error } = useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: {
        kind: 'user',
        'metadata.namespace': [CONTACTS_NAMESPACE, 'default'],
        'spec.details.birthday': CATALOG_FILTER_EXISTS,
      },
      fields: ['kind', 'metadata', 'spec'],
    });
    return items;
  }, [catalogApi]);

  if (error) {
    return (
      <Alert
        status="danger"
        icon
        role="alert"
        title="Could not get the birthdays"
        description={error.message}
      />
    );
  }
  if (!people) {
    return (
      <div role="status" aria-label="Loading">
        <Skeleton height={80} />
      </div>
    );
  }
  const upcoming = getUpcoming(people, days).slice(0, count);
  if (upcoming.length === 0) {
    return (
      <Text color="secondary">
        No birthdays in the next {days === 1 ? 'day' : `${days} days`}
      </Text>
    );
  }
  return (
    <ul
      aria-label="Upcoming birthdays"
      style={{
        display: 'grid',
        gap: 'var(--bui-space-3)',
        listStyle: 'none',
        margin: 0,
        padding: 0,
      }}
    >
      {upcoming.map(({ person, birthday, name }) => (
        <li key={stringifyEntityRef(person)}>
          <Flex direction="column" gap="0.5">
            <Flex align="center" gap="2">
              <Text weight="bold">
                <EntityRefLink entityRef={person} hideIcon>
                  {name}
                </EntityRefLink>
              </Text>
              {birthday.daysUntil === 0 && (
                <Badge
                  icon={<RiCake2Line />}
                  // Its own background is that of the card.
                  style={{
                    background: 'var(--bui-bg-solid)',
                    color: 'var(--bui-fg-solid)',
                  }}
                >
                  Today
                </Badge>
              )}
            </Flex>
            <Text variant="body-small" color="secondary">
              {describe(birthday)}
            </Text>
          </Flex>
        </li>
      ))}
    </ul>
  );
}
