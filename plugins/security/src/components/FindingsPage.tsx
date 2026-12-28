import { ResponseError } from '@backstage/errors';
import { useApi } from '@backstage/frontend-plugin-api';
import { Text } from '@backstage/ui';
import { ReactNode, useCallback } from 'react';
import { securityApiRef } from '../api';
import { useLoad } from '../useLoad';
import { NoMatches } from './filters';
import { FindingFilters, useFindingFilters } from './FindingFilters';
import { FindingsTable } from './FindingsTable';
import { loading, LoadError, Pages } from './parts';

import { SecurityLayout } from './SecurityLayout';

const PAGE_SIZE = 50;

/** `/security/findings`: open findings of entities that the user may see. */
export function FindingsPage() {
  const securityApi = useApi(securityApiRef);
  const { values, query, offset, update, clear } = useFindingFilters();
  const { value, error } = useLoad(
    useCallback(
      () => securityApi.listFindings({ ...query, limit: PAGE_SIZE, offset }),
      [securityApi, query, offset],
    ),
  );

  let body: ReactNode = loading;
  if (ResponseError.is(error) && error.statusCode === 403) {
    body = <Text color="secondary">You may not see findings.</Text>;
  } else if (error) {
    body = <LoadError error={error} what="the findings" />;
  } else if (value?.totalCount === 0 && Object.keys(query).length > 0) {
    body = <NoMatches what="findings" clear={clear} />;
  } else if (value?.totalCount === 0) {
    body = <Text color="secondary">There are no open findings.</Text>;
  } else if (value) {
    body = (
      <>
        <Text as="p" color="secondary">
          {value.totalCount === 1
            ? '1 finding'
            : `${value.totalCount} findings`}
        </Text>
        <FindingsTable label="Findings" findings={value.items} />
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
    <SecurityLayout title="Findings">
      <Text as="p" color="secondary">
        Open failures and CVEs of the entities whose findings you may see.
      </Text>
      <FindingFilters values={values} update={update} />
      {body}
    </SecurityLayout>
  );
}
