import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  EntityRefLink,
  useEntity,
} from '@backstage/plugin-catalog-react';
import { Alert, Flex, Skeleton, Text } from '@backstage/ui';
import {
  COMPANY_RELATION,
  hasEnded,
  PersonCompany,
} from '@beverts312/backstage-plugin-contacts-common';
import useAsync from 'react-use/esm/useAsync';
import { getCompanies } from '../filters';
import { nameOf } from '../nameOf';
import { describePeriod } from '../relationshipLabels';
import { Field, Fields, TitledCard } from './Fields';

type Stay = { person: Entity; stay: PersonCompany };

function Stays({ stays }: { stays: Stay[] }) {
  return (
    <Flex direction="column" gap="2">
      {stays.map(({ person, stay }, index) => (
        <Flex key={index} direction="column" gap="0.5">
          <Text>
            <EntityRefLink entityRef={person} hideIcon>
              {nameOf(person)}
            </EntityRefLink>
          </Text>
          {describePeriod(stay) && (
            <Text variant="body-small" color="secondary">
              {describePeriod(stay)}
            </Text>
          )}
        </Flex>
      ))}
    </Flex>
  );
}

/**
 * Entity page card with who works or worked at a company. The company itself
 * doesn't say, so this asks the catalog, which only gives those that the viewer
 * may see.
 *
 * @public
 */
export function CompanyPeopleCard() {
  const { entity } = useEntity();
  const catalogApi = useApi(catalogApiRef);
  const ref = stringifyEntityRef(entity);
  const { value, error, loading } = useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: { kind: 'user', [`relations.${COMPANY_RELATION}`]: ref },
    });
    return items
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
      .flatMap(person =>
        getCompanies(person)
          .filter(({ company }) => company === ref)
          .map((stay): Stay => ({ person, stay })),
      );
  }, [catalogApi, ref]);

  let content;
  if (loading) {
    content = (
      <div role="status" aria-label="Loading">
        <Skeleton height={36} />
      </div>
    );
  } else if (error) {
    content = (
      <Alert
        status="danger"
        icon
        role="alert"
        title="Could not get the people"
        description={error.message}
      />
    );
  } else if (!value?.length) {
    content = <Text color="secondary">Nobody that you may see</Text>;
  } else {
    const now = value.filter(({ stay }) => !hasEnded(stay));
    const before = value.filter(({ stay }) => hasEnded(stay));
    content = (
      <Fields>
        {now.length > 0 && (
          <Field label="Now">
            <Stays stays={now} />
          </Field>
        )}
        {before.length > 0 && (
          <Field label="Before">
            <Stays stays={before} />
          </Field>
        )}
      </Fields>
    );
  }
  return <TitledCard title="People">{content}</TitledCard>;
}
