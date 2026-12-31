import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';
import { screen } from '@testing-library/react';
import { sensorsApiRef } from '../api';
import { isSensorItem } from '../planItem';
import { SensorItemReadings } from './SensorItemReadings';

const item: PlanLayerItem = {
  ref: 'resource:default/sensor',
  title: 'Sensor',
  annotations: { 'sensors.beverts312.io/id': 'fake/1' },
};

it('shows it for something on a floor plan, by its annotations', async () => {
  const api = {
    getSensor: jest.fn(async () => ({
      staleAfterMs: 60_000,
      state: {
        reachable: true,
        readings: {
          humidity: { value: 45, observedAt: new Date().toISOString() },
        },
      },
    })),
  } as any;
  await renderInTestApp(
    <TestApiProvider
      apis={[[sensorsApiRef, api], mockApis.config({ data: {} })]}
    >
      <SensorItemReadings item={item} />
    </TestApiProvider>,
  );
  expect(await screen.findByText(/^45/)).toBeInTheDocument();
  expect(screen.getByText('Humidity')).toBeInTheDocument();
});

it('is only for its own devices', () => {
  expect(isSensorItem(item)).toBe(true);
  expect(isSensorItem({ ...item, annotations: undefined })).toBe(false);
});
