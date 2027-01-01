import { UserEntity } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Flex, Link, Text } from '@backstage/ui';
import {
  Birthday,
  getBirthday,
  isPerson,
} from '@beverts312/backstage-plugin-contacts-common';
import { getCompanies, getShownDetails, hasDetails } from '../filters';
import { formatDate } from '../formatDate';
import { CompanyPeriod } from './CompanyPeriod';
import { EditPersonButton } from './EditPersonButton';
import { Field, Fields, TitledCard } from './Fields';
import { FindProfiles } from './FindProfiles';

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
 * Entity page card with the birthday, location, job, companies and phone numbers of a user.
 * Renders nothing for other users without any of them.
 *
 * For people it also has the email address, and buttons to change them and to
 * find their social profiles, for those who may. Others have the address in the user card of Backstage.
 *
 * @public
 */
export function DetailsCard() {
  const { entity } = useEntity();
  if (!hasDetails(entity)) {
    return null;
  }
  const details = getShownDetails(entity);
  const companies = getCompanies(entity);
  const person = isPerson(entity);
  const email = person && (entity as UserEntity).spec.profile?.email;
  const birthday = details?.birthday && getBirthday(details.birthday);
  return (
    <TitledCard title="Details" action={person && <EditPersonButton />}>
      {!details && !email && companies.length === 0 && (
        <Text color="secondary">None yet</Text>
      )}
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
        {companies.length > 0 && (
          // Besides the one above, which is only text.
          <Field label="Work history">
            <Flex direction="column" gap="1">
              {companies.map((company, index) => (
                <CompanyPeriod key={index} {...company} />
              ))}
            </Flex>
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
      {person && <FindProfiles />}
    </TitledCard>
  );
}
