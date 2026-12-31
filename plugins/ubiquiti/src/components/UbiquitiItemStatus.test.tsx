import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { screen } from '@testing-library/react';
import { ubiquitiApiRef } from '../api';
import { getItemDevice } from '../planItem';
import { UbiquitiItemStatus } from './UbiquitiItemStatus';

const item: PlanLayerItem = {
  ref: 'resource:default/switch',
  title: 'Switch',
  type: 'ubiquiti-switch',
  annotations: {
    'ubiquiti.beverts312.io/console': 'home',
    'ubiquiti.beverts312.io/site-reference': 'default',
    'ubiquiti.beverts312.io/device-mac': '00:00:5e:00:53:02',
  },
};

it('shows it for something on a floor plan, by its annotations', async () => {
  const api = {
    listDevices: jest.fn(async () => ({
      items: [
        {
          type: 'switch',
          macAddress: '00:00:5e:00:53:02',
          name: 'Switch',
          model: 'USW 24',
          state: 'ONLINE',
          ipAddress: '192.0.2.2',
        },
      ],
    })),
  } as any;
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [ubiquitiApiRef, api],
        [catalogApiRef, catalogApiMock()],
      ]}
    >
      <UbiquitiItemStatus item={item} />
    </TestApiProvider>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );
  expect(await screen.findByText('Online')).toBeInTheDocument();
  expect(screen.getByText('USW 24')).toBeInTheDocument();
  expect(api.listDevices).toHaveBeenCalledWith({
    console: 'home',
    site: 'default',
  });
});

it('is only for its own devices', () => {
  expect(getItemDevice(item) !== undefined).toBe(true);
  expect(getItemDevice({ ...item, annotations: undefined }) !== undefined).toBe(
    false,
  );
});
