import { Content, EmptyState } from '@backstage/core-components';

export const PagesPage = () => (
  <Content>
    <EmptyState
      missing="content"
      title="No pages yet"
      description="Pages you create or that are shared with you will appear here."
    />
  </Content>
);
