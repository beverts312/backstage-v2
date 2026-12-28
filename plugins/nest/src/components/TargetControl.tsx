import { ButtonIcon, Flex, Text } from '@backstage/ui';
import {
  NestTemperatureScale,
  toCelsius,
  toDisplayTemperature,
} from '@beverts312/backstage-plugin-nest-common';
import { RiAddLine, RiSubtractLine } from '@remixicon/react';
import { useId } from 'react';

export const formatTemperature = (
  celsius: number,
  scale: NestTemperatureScale,
) =>
  `${toDisplayTemperature(celsius, scale)} ${
    scale === 'fahrenheit' ? '°F' : '°C'
  }`;

/** A temperature to heat or cool to, with buttons for one step up or down. */
export function TargetControl(props: {
  label: string;
  celsius: number;
  scale: NestTemperatureScale;
  /** Whether it can be set to a temperature. */
  isAllowed: (celsius: number) => boolean;
  isDisabled: boolean;
  onChange: (celsius: number) => void;
}) {
  const { label, celsius, scale, isAllowed, isDisabled, onChange } = props;
  const labelId = useId();
  const step = scale === 'fahrenheit' ? 1 : 0.5;
  const shown = toDisplayTemperature(celsius, scale);
  const lower = toCelsius(shown - step, scale);
  const higher = toCelsius(shown + step, scale);
  return (
    <Flex
      role="group"
      aria-labelledby={labelId}
      justify="between"
      align="center"
    >
      <Text id={labelId}>{label}</Text>
      <Flex align="center" gap="3">
        <ButtonIcon
          aria-label={`${label}: lower`}
          icon={<RiSubtractLine />}
          variant="secondary"
          isDisabled={isDisabled || !isAllowed(lower)}
          onPress={() => onChange(lower)}
        />
        <Text
          variant="title-x-small"
          aria-live="polite"
          style={{ minWidth: '4.5rem', textAlign: 'center' }}
        >
          {formatTemperature(celsius, scale)}
        </Text>
        <ButtonIcon
          aria-label={`${label}: higher`}
          icon={<RiAddLine />}
          variant="secondary"
          isDisabled={isDisabled || !isAllowed(higher)}
          onPress={() => onChange(higher)}
        />
      </Flex>
    </Flex>
  );
}
