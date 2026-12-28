import {
  RemixiconComponentType,
  RiAlarmWarningLine,
  RiGlobalLine,
  RiLockUnlockLine,
  RiQuestionLine,
  RiTimeLine,
} from '@remixicon/react';
import { Risk } from './risks';

const ICONS: Record<Risk, { icon: RemixiconComponentType; color: string }> = {
  missing: { icon: RiQuestionLine, color: 'var(--bui-fg-secondary)' },
  expired: { icon: RiAlarmWarningLine, color: 'var(--bui-fg-negative)' },
  expiring: { icon: RiTimeLine, color: 'var(--bui-fg-warning)' },
  public: { icon: RiGlobalLine, color: 'var(--bui-fg-announcement)' },
  'no-encryption-key': {
    icon: RiLockUnlockLine,
    color: 'var(--bui-fg-warning)',
  },
};

/** An icon only: whatever shows it also has to say what it is. */
export function RiskIcon(props: { risk: Risk; size?: number }) {
  const { icon: Icon, color } = ICONS[props.risk];
  return (
    <Icon
      size={props.size ?? 16}
      color={color}
      aria-hidden
      style={{ flexShrink: 0 }}
    />
  );
}
