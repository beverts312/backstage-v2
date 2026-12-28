import { Text } from '@backstage/ui';

export const ScheduleState = ({ paused }: { paused: boolean }) =>
  paused ? <Text color="warning">Paused</Text> : <Text>Active</Text>;
