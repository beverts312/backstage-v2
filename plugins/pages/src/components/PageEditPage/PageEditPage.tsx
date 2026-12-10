import { Content, Progress } from '@backstage/core-components';
import { useApi, useRouteRefParams } from '@backstage/frontend-plugin-api';
import useAsync from 'react-use/esm/useAsync';
import { pagesApiRef } from '../../api';
import { PageEditor } from '../../editor';
import { editPageRouteRef } from '../../routes';
import { PageLoadError } from '../PageLoadError';

/** A page's editor, at `/pages/:pageId/edit`. */
export const PageEditPage = () => {
  const { pageId } = useRouteRefParams(editPageRouteRef);
  const pagesApi = useApi(pagesApiRef);
  const { value, loading, error } = useAsync(
    () => pagesApi.getPage(pageId),
    [pagesApi, pageId],
  );

  let body;
  if (error) {
    body = <PageLoadError error={error} />;
  } else if (loading || !value) {
    body = <Progress />;
  } else {
    // Keyed so that opening another page starts a fresh editor.
    body = <PageEditor key={value.page.id} initial={value} />;
  }
  return <Content>{body}</Content>;
};
