import {
  PlanMark,
  PlanScale,
  PlanTone,
} from '@beverts312/backstage-plugin-places-react';

/** The color of a room without one of its own, which others start from. */
const BASE = 'var(--bui-bg-neutral-2)';
const LOW = 'var(--bui-fg-announcement)';
const HIGH = 'var(--bui-fg-negative)';
/** In percent. More would make text on it hard to read. */
const STRONGEST = 65;
const TONE_STRENGTH = 40;

const TONES: Record<PlanTone, string> = {
  neutral: 'var(--bui-fg-secondary)',
  info: 'var(--bui-fg-announcement)',
  success: 'var(--bui-fg-positive)',
  warning: 'var(--bui-fg-warning)',
  danger: 'var(--bui-fg-negative)',
};

const mix = (color: string, percent: number) =>
  `color-mix(in oklab, ${color} ${Math.round(percent)}%, ${BASE})`;

export const toneColor = (tone: PlanTone) =>
  mix(TONES[tone], tone === 'neutral' ? TONE_STRENGTH / 2 : TONE_STRENGTH);

/** The color at a level of a scale, from 0 to 1. */
export function levelColor(level: number, colors: PlanScale['colors']): string {
  const at = Math.min(1, Math.max(0, level));
  if (colors === 'sequential') {
    return mix(LOW, at * STRONGEST);
  }
  return mix(at < 0.5 ? LOW : HIGH, Math.abs(at - 0.5) * 2 * STRONGEST);
}

/** The color of a room or item, if the layer gives it one. */
export function colorOf(
  mark: PlanMark | undefined,
  scale: PlanScale | undefined,
): string | undefined {
  if (mark?.tone) {
    return toneColor(mark.tone);
  }
  return mark?.level !== undefined && Number.isFinite(mark.level) && scale
    ? levelColor(mark.level, scale.colors)
    : undefined;
}
