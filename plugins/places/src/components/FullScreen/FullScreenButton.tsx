import { Button } from '@backstage/ui';
import { RiCollapseDiagonalLine, RiExpandDiagonalLine } from '@remixicon/react';
import { useFullScreen } from './useFullScreen';

/** Fills the screen with the `FullScreenArea` that this is in, and back. */
export function FullScreenButton() {
  const { isOn, toggle } = useFullScreen();
  return toggle ? (
    <Button
      variant="secondary"
      iconStart={isOn ? <RiCollapseDiagonalLine /> : <RiExpandDiagonalLine />}
      onPress={toggle}
    >
      {isOn ? 'Exit full screen' : 'Full screen'}
    </Button>
  ) : null;
}
