import { Link } from '@backstage/core-components';
import { useRouteRef } from '@backstage/frontend-plugin-api';
import { Text } from '@backstage/ui';
import { Page } from '@beverts312/backstage-plugin-pages-common';
import { pageRouteRef } from '../../routes';
import { PageTreeNode, buildPageTree } from './buildPageTree';

const listStyle = { listStyle: 'none', margin: 0, paddingLeft: 0 };
const nestedStyle = { ...listStyle, paddingLeft: 'var(--bui-space-4)' };

const TreeLevel = ({
  nodes,
  currentId,
  nested,
}: {
  nodes: PageTreeNode[];
  currentId?: string;
  nested?: boolean;
}) => {
  const pageRoute = useRouteRef(pageRouteRef);
  return (
    <ul style={nested ? nestedStyle : listStyle}>
      {nodes.map(({ page, children }) => {
        const current = page.id === currentId;
        return (
          <li key={page.id} style={{ margin: 'var(--bui-space-1) 0' }}>
            <Link
              to={pageRoute?.({ pageId: page.id }) ?? page.id}
              aria-current={current ? 'page' : undefined}
              style={current ? { fontWeight: 'bold' } : undefined}
            >
              {page.title}
            </Link>
            {page.status === 'draft' && (
              <Text as="span" variant="body-x-small" color="secondary">
                {' '}
                Draft
              </Text>
            )}
            {children.length > 0 && (
              <TreeLevel nodes={children} currentId={currentId} nested />
            )}
          </li>
        );
      })}
    </ul>
  );
};

/**
 * The pages arranged by parent, each linking to its read view. The current
 * page, if any, is marked.
 */
export const PageTree = ({
  pages,
  currentId,
}: {
  pages: Page[];
  currentId?: string;
}) => (
  <nav aria-label="Pages">
    <TreeLevel nodes={buildPageTree(pages)} currentId={currentId} />
  </nav>
);
