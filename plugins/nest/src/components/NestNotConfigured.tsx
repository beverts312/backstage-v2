import { Text } from '@backstage/ui';

export const NestNotConfigured = () => (
  <Text color="secondary">
    No Nest account is set up. Add it as <code>nest</code> in the app config.
  </Text>
);
