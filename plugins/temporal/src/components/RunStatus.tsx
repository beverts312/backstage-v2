import { Text } from '@backstage/ui';
import { TemporalWorkflowStatus } from '@beverts312/backstage-plugin-temporal-common';
import { STATUSES } from './format';

export function RunStatus({ status }: { status: TemporalWorkflowStatus }) {
  const { label, color } = STATUSES[status];
  return <Text color={color}>{label}</Text>;
}
