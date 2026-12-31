import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { hueApiRef } from '../api';
import { getItemTarget } from '../planItem';
import { HueItemControls } from './HueItemControls';

const item: PlanLayerItem = {
  ref: 'resource:default/lamp',
  title: 'Lamp',
  type: 'hue-light',
  annotations: {
    'hue.beverts312.io/bridge': 'home',
    'hue.beverts312.io/resource-id': 'lamp',
  },
};

it('shows it for something on a floor plan, by its annotations', async () => {
  const light = {
    bridge: 'home',
    resourceId: 'lamp',
    type: 'light',
    name: 'Lamp',
    capabilities: { brightness: true, color: true },
    state: { on: false, brightness: 60, reachable: true },
  };
  const api = {
    getResource: jest.fn(async () => light),
    changeState: jest.fn(async () => light),
  } as any;
  await renderInTestApp(
    <TestApiProvider apis={[[hueApiRef, api], mockApis.permission()]}>
      <HueItemControls item={item} />
    </TestApiProvider>,
  );
  await userEvent.click(await screen.findByRole('switch', { name: 'On' }));
  expect(api.changeState).toHaveBeenCalledWith(
    { bridge: 'home', resourceId: 'lamp' },
    { on: true },
  );
  expect(screen.getByRole('slider', { name: 'Brightness' })).toBeEnabled();
  expect(screen.getByLabelText('Color')).toBeEnabled();
});

it('is only for its own devices', () => {
  expect(getItemTarget(item) !== undefined).toBe(true);
  expect(getItemTarget({ ...item, annotations: undefined }) !== undefined).toBe(
    false,
  );
  expect(getItemTarget({ ...item, type: undefined }) !== undefined).toBe(false);
});
