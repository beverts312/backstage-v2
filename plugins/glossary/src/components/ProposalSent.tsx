import { Link } from '@backstage/core-components';
import { useRouteRef } from '@backstage/frontend-plugin-api';
import { Alert } from '@backstage/ui';
import { ChangeRequest } from '@beverts312/backstage-plugin-glossary-common';
import { changeRequestRouteRef } from '../routes';

/** Confirms that a change request was sent, with a link to it. */
export const ProposalSent = ({ request }: { request: ChangeRequest }) => {
  const changeRequestRoute = useRouteRef(changeRequestRouteRef);
  return (
    <Alert
      status="success"
      title="Your suggestion was sent for review"
      description={
        <>
          An owner of the term or a glossary admin will review it.{' '}
          <Link to={changeRequestRoute?.({ id: request.id }) ?? request.id}>
            View your change request
          </Link>
          .
        </>
      }
    />
  );
};
