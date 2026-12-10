import { Content, Progress } from '@backstage/core-components';
import { useApi, useRouteRefParams } from '@backstage/frontend-plugin-api';
import useAsync from 'react-use/esm/useAsync';
import { pagesApiRef } from '../../api';
import { PageEditor } from '../../editor';
import { editPageRouteRef } from '../../routes';
import { usePagePermissions } from '../../permissions';
import { PageLoadError, PageNotAllowed } from '../PageLoadError';

/** A page's editor, at `/pages/:pageId/edit`. */
export const PageEditPage = () => {
  const { pageId } = useRouteRefParams(editPageRouteRef);
  const pagesApi = useApi(pagesApiRef);
  const { value, loading, error } = useAsync(
    () => pagesApi.getPage(pageId),
    [pagesApi, pageId],
  );

  const permissions = usePagePermissions(pageId, value);

  let body;
  if (error) {
    body = <PageLoadError error={error} />;
  } else if (loading || !value || permissions.loading) {
    body = <Progress />;
  } else if (!permissions.canUpdate) {
    body = <PageNotAllowed pageId={pageId} title="You can't edit this page" />;
  } else {
    // Keyed so that opening another page starts a fresh editor.
    body = <PageEditor key={value.page.id} initial={value} />;
  }
  return <Content>{body}</Content>;
};
