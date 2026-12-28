import { ResponseError } from '@backstage/errors';
import { useApi } from '@backstage/frontend-plugin-api';
import { Flex, Select, Text } from '@backstage/ui';
import { ListExemptions } from '@beverts312/backstage-plugin-security-common';
import { ReactNode, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { securityApiRef } from '../api';
import { addDays, ENDING_DAYS } from '../exemptions';
import { useLoad } from '../useLoad';
import { ExemptionsTable } from './ExemptionsTable';
import { loading, LoadError, Pages } from './parts';
import { SecurityLayout } from './SecurityLayout';

const PAGE_SIZE = 50;

interface View {
  id: string;
  label: string;
  none: string;
  query: () => ListExemptions['query'];
}

const VIEWS: [View, ...View[]] = [
  {
    id: 'current',
    label: 'In effect or requested',
    none: 'No exemptions are in effect or requested.',
    query: () => ({
      state: ['requested', 'scheduled', 'active'],
      sort: 'ending',
    }),
  },
  {
    id: 'waiting',
    label: 'Waiting for a decision',
    none: 'No requests are waiting for a decision.',
    query: () => ({ state: ['requested'] }),
  },
  {
    id: 'ending',
    label: `Ending within ${ENDING_DAYS} days`,
    none: `No exemptions end within ${ENDING_DAYS} days.`,
    query: () => ({
      state: ['active'],
      endsBefore: addDays(new Date(), ENDING_DAYS).toISOString(),
      sort: 'ending',
    }),
  },
  {
    id: 'all',
    label: 'All, also past ones',
    none: 'There are no exemptions yet.',
    query: () => ({}),
  },
];

/** `/security/exemptions`: those that the user may see. Admins decide here. */
export function ExemptionsPage() {
  const securityApi = useApi(securityApiRef);
  // Kept in the URL.
  const [params, setParams] = useSearchParams();
  const view = VIEWS.find(({ id }) => id === params.get('show')) ?? VIEWS[0];
  const offset = Math.max(0, Math.trunc(Number(params.get('offset'))) || 0);
  const go = (show: string, nextOffset: number) =>
    setParams(
      {
        ...(show !== VIEWS[0].id && { show }),
        ...(nextOffset > 0 && { offset: String(nextOffset) }),
      },
      { replace: true },
    );
  const { value, error, reload } = useLoad(
    useCallback(
      () =>
        securityApi.listExemptions({
          ...view.query(),
          limit: PAGE_SIZE,
          offset,
        }),
      [securityApi, view, offset],
    ),
  );

  let body: ReactNode = loading;
  if (ResponseError.is(error) && error.statusCode === 403) {
    body = <Text color="secondary">You may not see exemptions.</Text>;
  } else if (error) {
    body = <LoadError error={error} what="the exemptions" />;
  } else if (value?.totalCount === 0) {
    body = <Text color="secondary">{view.none}</Text>;
  } else if (value) {
    body = (
      <>
        <ExemptionsTable exemptions={value.items} onChanged={reload} />
        <Pages
          pageSize={PAGE_SIZE}
          offset={offset}
          totalCount={value.totalCount}
          onChange={next => go(view.id, next)}
        />
      </>
    );
  }
  return (
    <SecurityLayout title="Exemptions">
      <Text as="p" color="secondary">
        Failures and CVEs that are accepted for a while, of entities whose
        findings you may see. Request one on the Security tab of an entity.
      </Text>
      <Flex>
        <Select
          label="Show"
          style={{ width: 260 }}
          options={VIEWS.map(({ id, label }) => ({ id, label }))}
          value={view.id}
          onChange={key => go(String(key), 0)}
        />
      </Flex>
      {body}
    </SecurityLayout>
  );
}
