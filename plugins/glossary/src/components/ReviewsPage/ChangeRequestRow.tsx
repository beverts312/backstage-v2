import { Link } from '@backstage/core-components';
import { useRouteRef } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Badge, Card, CardBody, Flex, Text } from '@backstage/ui';
import { ChangeRequest } from '@beverts312/backstage-plugin-glossary-common';
import { changeRequestRouteRef } from '../../routes';
import {
  ACTION_TITLES,
  STATUS_LABELS,
} from '../ChangeRequestPage/ChangeRequestPage';
import { useTermById } from '../TermLink';
import { formatTimestamp } from '../TermPage/RevisionHistory';

/** The name a request is about: the proposed name, or the term's own. */
function useRequestTermName(request: ChangeRequest) {
  const { value: term, loading } = useTermById(
    request.proposed ? undefined : request.termId,
  );
  if (request.proposed) return request.proposed.name;
  if (loading) return '…';
  return term?.name ?? 'a deleted term';
}

/** One change request in a list, linking to its page. */
export const ChangeRequestRow = ({
  request,
  showAuthor = true,
}: {
  request: ChangeRequest;
  showAuthor?: boolean;
}) => {
  const changeRequestRoute = useRouteRef(changeRequestRouteRef);
  const name = useRequestTermName(request);
  return (
    <Card>
      <CardBody>
        <Flex justify="between" align="center" gap="3">
          <Flex direction="column" gap="1">
            <Link to={changeRequestRoute?.({ id: request.id }) ?? request.id}>
              {ACTION_TITLES[request.action]}: {name}
            </Link>
            <Text variant="body-small" color="secondary">
              {showAuthor && (
                <>
                  By <EntityRefLink entityRef={request.authorRef} /> ·{' '}
                </>
              )}
              {formatTimestamp(request.createdAt)}
            </Text>
          </Flex>
          <Badge>{STATUS_LABELS[request.status]}</Badge>
        </Flex>
      </CardBody>
    </Card>
  );
};
