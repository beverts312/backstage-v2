import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { kasaApiRef } from '../api';
import { isKasaItem } from '../planItem';
import { KasaItemControls } from './KasaItemControls';

const item: PlanLayerItem = {
  ref: 'resource:default/plug',
  title: 'Plug',
  annotations: { 'kasa.beverts312.io/device': 'true' },
};

it('shows it for something on a floor plan, by its annotations', async () => {
  const device = {
    entityRef: item.ref,
    name: 'Plug',
    type: 'plug',
    on: false,
    protected: false,
    reachable: true,
  };
  const api = {
    getDevice: jest.fn(async () => device),
    changeState: jest.fn(async () => device),
  } as any;
  await renderInTestApp(
    <TestApiProvider apis={[[kasaApiRef, api], mockApis.permission()]}>
      <KasaItemControls item={item} />
    </TestApiProvider>,
  );
  await userEvent.click(await screen.findByRole('switch', { name: 'On' }));
  expect(api.changeState).toHaveBeenCalledWith(item.ref, { on: true });
});

it('is only for its own devices', () => {
  expect(isKasaItem(item)).toBe(true);
  expect(isKasaItem({ ...item, annotations: undefined })).toBe(false);
});
