import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { goveeApiRef } from '../api';
import { getItemDeviceId } from '../planItem';
import { GoveeItemControls } from './GoveeItemControls';

const item: PlanLayerItem = {
  ref: 'resource:default/lamp',
  title: 'Lamp',
  type: 'govee-light',
  annotations: { 'govee.beverts312.io/device-id': 'ID' },
};

it('shows it for something on a floor plan, by its annotations', async () => {
  const light = {
    deviceId: 'ID',
    name: 'Lamp',
    model: 'H6199',
    capabilities: { brightness: true, color: true },
    state: { on: false, brightness: 60, reachable: true },
  };
  const api = {
    getLight: jest.fn(async () => light),
    changeState: jest.fn(async () => light),
  } as any;
  await renderInTestApp(
    <TestApiProvider apis={[[goveeApiRef, api], mockApis.permission()]}>
      <GoveeItemControls item={item} />
    </TestApiProvider>,
  );
  await userEvent.click(await screen.findByRole('switch', { name: 'On' }));
  expect(api.changeState).toHaveBeenCalledWith('ID', { on: true });
  expect(screen.getByLabelText('Color')).toBeEnabled();
});

it('is only for its own devices', () => {
  expect(getItemDeviceId(item) !== undefined).toBe(true);
  expect(
    getItemDeviceId({ ...item, annotations: undefined }) !== undefined,
  ).toBe(false);
  expect(getItemDeviceId({ ...item, type: undefined }) !== undefined).toBe(
    false,
  );
});
