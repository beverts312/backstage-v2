import { Link } from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Alert, Flex, Text } from '@backstage/ui';
import { GlossaryTerm } from '@beverts312/backstage-plugin-glossary-common';
import useAsync from 'react-use/esm/useAsync';
import { glossaryApiRef } from '../../api';
import { changeRequestRouteRef } from '../../routes';
import { ACTION_TITLES } from '../ChangeRequestPage/ChangeRequestPage';
import { formatTimestamp } from './RevisionHistory';

/**
 * The term's open change requests, if any, so readers know changes are
 * pending and reviewers can find them. `refreshKey` reloads the list.
 */
export const OpenProposals = ({
  term,
  refreshKey,
}: {
  term: GlossaryTerm;
  refreshKey?: unknown;
}) => {
  const glossaryApi = useApi(glossaryApiRef);
  const changeRequestRoute = useRouteRef(changeRequestRouteRef);
  const { value } = useAsync(
    () =>
      glossaryApi
        .listChangeRequests({ termId: term.id, status: 'open', limit: 10 })
        .catch(() => undefined),
    [glossaryApi, term.id, term.currentRevisionId, refreshKey],
  );
  if (!value || value.totalCount === 0) {
    return null;
  }
  const title =
    value.totalCount === 1
      ? '1 open suggestion for this term'
      : `${value.totalCount} open suggestions for this term`;
  return (
    <Alert
      status="info"
      title={title}
      description={
        <Flex
          direction="column"
          gap="1"
          role="list"
          aria-label="Open suggestions"
        >
          {value.items.map(request => (
            <Text key={request.id} role="listitem">
              <Link to={changeRequestRoute?.({ id: request.id }) ?? request.id}>
                {ACTION_TITLES[request.action]}
              </Link>{' '}
              by <EntityRefLink entityRef={request.authorRef} />,{' '}
              {formatTimestamp(request.createdAt)}
            </Text>
          ))}
        </Flex>
      }
    />
  );
};
