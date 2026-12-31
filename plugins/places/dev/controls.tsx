import { Switch } from '@backstage/ui';
import { ItemControlsBlueprint } from '@beverts312/backstage-plugin-places-react';
import { useState } from 'react';

function ExampleSwitch() {
  const [isOn, setIsOn] = useState(false);
  return <Switch label="Example switch" isSelected={isOn} onChange={setIsOn} />;
}

/** For lights. It switches nothing. */
export const lightControls = ItemControlsBlueprint.make({
  name: 'lights',
  params: {
    filter: ({ type }) => /light|lamp/.test(type ?? ''),
    loader: async () => ExampleSwitch,
  },
});
