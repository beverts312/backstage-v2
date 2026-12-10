import {
  EmptyState,
  Link,
  ResponseErrorPanel,
} from '@backstage/core-components';
import { useRouteRef } from '@backstage/frontend-plugin-api';
import { ResponseError } from '@backstage/errors';
import { pageRouteRef, rootRouteRef } from '../../routes';

/**
 * Why a page could not be loaded. A page the user may not see is reported
 * as not found, as the backend does.
 */
export const PageLoadError = ({ error }: { error: Error }) => {
  const rootRoute = useRouteRef(rootRouteRef);
  if (
    error instanceof ResponseError &&
    (error.statusCode === 404 || error.statusCode === 400)
  ) {
    return (
      <EmptyState
        missing="data"
        title="Page not found"
        description="This page does not exist, or you do not have access to it."
        action={<Link to={rootRoute?.() ?? '..'}>Back to all pages</Link>}
      />
    );
  }
  return <ResponseErrorPanel error={error} />;
};

/** Shown in place of a view of a page the user may read but not change. */
export const PageNotAllowed = ({
  pageId,
  title,
}: {
  pageId: string;
  /** What the user may not do, such as "You can't edit this page". */
  title: string;
}) => {
  const pageRoute = useRouteRef(pageRouteRef);
  return (
    <EmptyState
      missing="data"
      title={title}
      description="Ask the page's owner for access."
      action={
        <Link to={pageRoute?.({ pageId }) ?? '..'}>Back to the page</Link>
      }
    />
  );
};
