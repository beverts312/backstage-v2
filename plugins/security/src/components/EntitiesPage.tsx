import { ResponseError } from '@backstage/errors';
import { useApi } from '@backstage/frontend-plugin-api';
import { Text } from '@backstage/ui';
import { ReactNode, useCallback } from 'react';
import { securityApiRef } from '../api';
import { useLoad } from '../useLoad';
import { NoMatches } from './filters';
import { EntityFilters, useEntityFilters } from './EntityFilters';
import { loading, LoadError, Pages } from './parts';
import { PostureTable } from './PostureTable';
import { SecurityLayout } from './SecurityLayout';

const PAGE_SIZE = 50;

/** `/security/entities`: how the entities that the user may see do, worst first. */
export function EntitiesPage() {
  const securityApi = useApi(securityApiRef);
  const { values, query, offset, update, clear } = useEntityFilters();
  const { value, error } = useLoad(
    useCallback(
      () => securityApi.listEntities({ ...query, limit: PAGE_SIZE, offset }),
      [securityApi, query, offset],
    ),
  );

  let body: ReactNode = loading;
  if (ResponseError.is(error) && error.statusCode === 403) {
    body = <Text color="secondary">You may not see findings.</Text>;
  } else if (error) {
    body = <LoadError error={error} what="the entities" />;
  } else if (value?.totalCount === 0 && Object.keys(query).length > 0) {
    body = <NoMatches what="entities" clear={clear} />;
  } else if (value?.totalCount === 0) {
    body = (
      <Text color="secondary">
        There are no entities whose findings you may see.
      </Text>
    );
  } else if (value) {
    body = (
      <>
        <Text as="p" color="secondary">
          {value.totalCount === 1 ? '1 entity' : `${value.totalCount} entities`}
        </Text>
        <PostureTable
          label="Entities"
          entityLabel="Entity"
          summaries={value.items}
        />
        <Pages
          pageSize={PAGE_SIZE}
          offset={offset}
          totalCount={value.totalCount}
          onChange={next => update({ offset: next })}
        />
      </>
    );
  }
  return (
    <SecurityLayout title="Entities">
      <Text as="p" color="secondary">
        The entities whose findings you may see, worst first. Systems and
        components count with their parts and what those depend on.
      </Text>
      <EntityFilters values={values} update={update} />
      {body}
    </SecurityLayout>
  );
}
