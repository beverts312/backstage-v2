import { describeProtectDevice } from './describeDevice';
import { ProtectDevice } from './types';

const device = (change: Partial<ProtectDevice>): ProtectDevice => ({
  console: 'home',
  deviceId: 'a1',
  type: 'sensor',
  name: 'Door',
  measures: ['motion'],
  state: { connected: true },
  ...change,
});
const capabilitiesOf = (change: Partial<ProtectDevice>) =>
  describeProtectDevice(device(change)).capabilities;

it('describes what a device is and can do, and not its state', () => {
  expect(describeProtectDevice(device({ model: 'UP Sense' }))).toEqual({
    deviceId: 'home/a1',
    name: 'Door',
    type: 'sensor',
    model: 'UP Sense',
    capabilities: { sensor: { measures: ['motion'] } },
  });
  expect(capabilitiesOf({ type: 'camera' })).toEqual({
    sensor: { measures: ['motion'] },
    camera: { live: false },
  });
  // Not a light: more people may see those.
  expect(capabilitiesOf({ type: 'floodlight' })).toEqual({
    sensor: { measures: ['motion'] },
  });
  expect(capabilitiesOf({ type: 'recorder', measures: [] })).toEqual({});
});
