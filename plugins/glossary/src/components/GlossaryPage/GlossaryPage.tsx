import { Content, EmptyState } from '@backstage/core-components';

export const GlossaryPage = () => (
  <Content>
    <EmptyState
      missing="content"
      title="No terms yet"
      description="Glossary terms and their definitions will appear here."
    />
  </Content>
);
