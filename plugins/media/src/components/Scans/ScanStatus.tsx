import { Text } from '@backstage/ui';
import { MediaScan } from '@beverts312/backstage-plugin-media-common';

const STATES = {
  running: { label: 'Running', color: 'info' },
  done: { label: 'Done', color: 'success' },
  failed: { label: 'Failed', color: 'danger' },
  stopped: { label: 'Stopped', color: 'warning' },
} as const;

export function ScanStatus({ state }: Pick<MediaScan, 'state'>) {
  const { label, color } = STATES[state];
  return <Text color={color}>{label}</Text>;
}

export const isRunning = ({ state }: Pick<MediaScan, 'state'>) =>
  state === 'running';

export const formatTime = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
