import { MarkdownContent } from '@backstage/core-components';
import { Text } from '@backstage/ui';
import { PolicyContent } from '@beverts312/backstage-plugin-security-common';

export function Heading({ children }: { children: string }) {
  return (
    <Text as="h3" variant="body-medium" weight="bold">
      {children}
    </Text>
  );
}

/** What a policy requires, and how to fix a failure. Sanitizes the Markdown. */
export function PolicyTexts(props: {
  content: Pick<PolicyContent, 'description' | 'remediation'>;
}) {
  const { description, remediation } = props.content;
  return (
    <>
      <div>
        <Heading>What it requires</Heading>
        <MarkdownContent content={description} />
      </div>
      {remediation.trim() && (
        <div>
          <Heading>How to fix it</Heading>
          <MarkdownContent content={remediation} />
        </div>
      )}
    </>
  );
}
