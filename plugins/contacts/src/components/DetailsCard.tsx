import { ANNOTATION_EDIT_URL, UserEntity } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Flex, Link, Text } from '@backstage/ui';
import {
  Birthday,
  getBirthday,
  isContact,
} from '@beverts312/backstage-plugin-contacts-common';
import { getShownDetails, hasDetails } from '../filters';
import { Field, Fields, TitledCard } from './Fields';

function formatDate({ year, month, day }: Birthday) {
  // In UTC on both sides, so that it can't become the day before. 2000 has a
  // 29 February.
  return new Date(Date.UTC(year ?? 2000, month - 1, day)).toLocaleDateString(
    undefined,
    {
      timeZone: 'UTC',
      month: 'long',
      day: 'numeric',
      year: year === undefined ? undefined : 'numeric',
    },
  );
}

function describeBirthday({ age, daysUntil }: Birthday) {
  let when = `in ${daysUntil} days`;
  if (daysUntil === 0) {
    when = 'today';
  } else if (daysUntil === 1) {
    when = 'tomorrow';
  }
  if (age === undefined) {
    return `Birthday ${when}`;
  }
  return daysUntil === 0
    ? `Turned ${age} today`
    : `${age} years old, turns ${age + 1} ${when}`;
}

/**
 * Entity page card with the birthday, location, job and phone numbers of a user.
 * Renders nothing for other users without any of them.
 *
 * For contacts it also has the email address and a link to edit them. Others have
 * those in the user card of Backstage, which is mostly about groups.
 *
 * @public
 */
export function DetailsCard() {
  const { entity } = useEntity();
  if (!hasDetails(entity)) {
    return null;
  }
  const details = getShownDetails(entity);
  const contact = isContact(entity);
  const email = contact && (entity as UserEntity).spec.profile?.email;
  const editUrl = contact && entity.metadata.annotations?.[ANNOTATION_EDIT_URL];
  const birthday = details?.birthday && getBirthday(details.birthday);
  return (
    <TitledCard
      title="Details"
      action={
        editUrl && (
          <Link
            href={editUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Edit details"
          >
            Edit
          </Link>
        )
      }
    >
      {!details && !email && <Text color="secondary">None yet</Text>}
      <Fields>
        {birthday && (
          <Field label="Birthday">
            <Flex direction="column" gap="0.5">
              <Text>{formatDate(birthday)}</Text>
              <Text variant="body-small" color="secondary">
                {describeBirthday(birthday)}
              </Text>
            </Flex>
          </Field>
        )}
        {details?.location && (
          <Field label="Location">
            <Text>{details.location}</Text>
          </Field>
        )}
        {details?.title && (
          <Field label="Title">
            <Text>{details.title}</Text>
          </Field>
        )}
        {details?.company && (
          <Field label="Company">
            <Text>{details.company}</Text>
          </Field>
        )}
        {details && details.phones.length > 0 && (
          <Field label="Phone">
            <Flex direction="column" gap="1">
              {details.phones.map(({ label, number }, index) => (
                <Text key={index}>
                  <Link href={`tel:${number.replace(/[^+\d]/g, '')}`}>
                    {number}
                  </Link>
                  {label && ` (${label})`}
                </Text>
              ))}
            </Flex>
          </Field>
        )}
        {email && (
          <Field label="Email">
            <Link href={`mailto:${email}`}>{email}</Link>
          </Field>
        )}
      </Fields>
    </TitledCard>
  );
}
