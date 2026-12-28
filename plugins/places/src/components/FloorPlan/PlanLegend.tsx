import { Flex, Text } from '@backstage/ui';
import {
  PlanLayerData,
  PlanTone,
} from '@beverts312/backstage-plugin-places-react';
import { levelColor, toneColor } from './planColors';

const BORDER = '1px solid var(--bui-border-2)';

/** What the colors of a layer mean. */
export function PlanLegend(props: { layer: PlanLayerData }) {
  const { scale, tones = {} } = props.layer;
  const entries = Object.entries(tones) as [PlanTone, string][];
  if (!scale && !entries.length) {
    return <span />;
  }
  return (
    <Flex
      role="group"
      aria-label="Legend"
      align="center"
      gap="3"
      style={{ flexWrap: 'wrap' }}
    >
      {scale && (
        <Flex align="center" gap="2">
          <Text variant="body-small">{scale.from}</Text>
          <span
            aria-hidden
            style={{
              width: 80,
              height: 12,
              border: BORDER,
              borderRadius: 2,
              background: `linear-gradient(to right, ${[0, 0.5, 1]
                .map(level => levelColor(level, scale.colors))
                .join(', ')})`,
            }}
          />
          <Text variant="body-small">{scale.to}</Text>
        </Flex>
      )}
      {entries.map(([tone, meaning]) => (
        <Flex key={tone} align="center" gap="2">
          <span
            aria-hidden
            style={{
              width: 12,
              height: 12,
              border: BORDER,
              borderRadius: 2,
              background: toneColor(tone),
            }}
          />
          <Text variant="body-small">{meaning}</Text>
        </Flex>
      ))}
    </Flex>
  );
}
