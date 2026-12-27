import { Flex, Text } from '@backstage/ui';
import {
  GoveeLightWithState,
  goveeStateControlPermission,
} from '@beverts312/backstage-plugin-govee-common';
import { LightControls } from '@beverts312/backstage-plugin-lights-react';
import { useGoveeLight } from '../useGoveeLight';
import { GOVEE_TEXTS } from './texts';

/**
 * Controls for a light: what it supports of on and off, brightness, color and
 * temperature. They follow the state, and are disabled for users who may only
 * see it.
 *
 * @public
 */
export function GoveeControls(props: {
  deviceId: string;
  /** Shown until the current state is loaded. */
  initial?: GoveeLightWithState;
  /** `compact` puts color and temperature behind a button. */
  variant?: 'full' | 'compact';
}) {
  const { deviceId, initial, variant = 'full' } = props;
  const { snapshot, change } = useGoveeLight(deviceId, initial);
  return (
    <Flex direction="column" gap="4">
      <LightControls
        snapshot={snapshot}
        onChange={change}
        permission={goveeStateControlPermission}
        texts={GOVEE_TEXTS}
        variant={variant}
      />
      {variant === 'full' && snapshot.light && !snapshot.loadError && (
        <Text variant="body-small" color="secondary">
          Changes made elsewhere, such as in the Govee Home app, can take a
          minute or more to show here.
        </Text>
      )}
    </Flex>
  );
}
