import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nestApiRef } from '../api';
import { getItemDeviceId } from '../planItem';
import { NestItemControls } from './NestItemControls';

const item: PlanLayerItem = {
  ref: 'resource:default/hall',
  title: 'Hall',
  type: 'nest-thermostat',
  annotations: { 'nest.beverts312.io/device-id': 'ID' },
};

it('shows it for something on a floor plan, by its annotations', async () => {
  const thermostat = {
    type: 'thermostat',
    deviceId: 'ID',
    name: 'Hall',
    scale: 'celsius',
    modes: ['heat', 'off'],
    eco: true,
    limits: { minCelsius: 10, maxCelsius: 30 },
    state: {
      reachable: true,
      temperatureCelsius: 19.3,
      mode: 'heat',
      heatCelsius: 20,
    },
  };
  const api = {
    getThermostat: jest.fn(async () => thermostat),
    changeState: jest.fn(async () => thermostat),
  } as any;
  await renderInTestApp(
    <TestApiProvider apis={[[nestApiRef, api], mockApis.permission()]}>
      <NestItemControls item={item} />
    </TestApiProvider>,
  );
  expect(await screen.findByRole('switch', { name: 'Eco' })).toBeEnabled();
  expect(api.getThermostat).toHaveBeenCalledWith('ID');
  await userEvent.click(screen.getByRole('radio', { name: 'Off' }));
  expect(screen.getByRole('radio', { name: 'Off' })).toBeChecked();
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
