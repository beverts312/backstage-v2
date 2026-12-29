import { Content } from '@backstage/core-components';
import { usePermission } from '@backstage/plugin-permission-react';
import { Alert, Flex, Text } from '@backstage/ui';
import { securityPolicyManagePermission } from '@beverts312/backstage-plugin-security-common';
import { ReactNode } from 'react';
import { loading } from './parts';

/** The title, and the form for those who may use it. */
export function EditorPage(props: {
  /** What it edits, such as `policies`. */
  what: string;
  title: string;
  back: ReactNode;
  children: ReactNode;
}) {
  const { allowed, loading: isLoading } = usePermission({
    permission: securityPolicyManagePermission,
  });
  let body = props.children;
  if (isLoading) {
    body = loading;
  } else if (!allowed) {
    body = (
      <Alert
        status="warning"
        icon
        role="alert"
        title={`You may not edit ${props.what}`}
      />
    );
  }
  return (
    <Content>
      <Flex direction="column" gap="4">
        {props.back}
        <Text as="h2" variant="title-small">
          {props.title}
        </Text>
        {body}
      </Flex>
    </Content>
  );
}
