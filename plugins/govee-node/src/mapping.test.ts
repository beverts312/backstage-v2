import { ApiDevice } from './CloudApi';
import { toCommands, toLight, toState } from './mapping';
import { fakeDevices } from './testUtils/fixtures';

// Not in the fake, as Govee's reference only has a brightness in percent.
describe('a light with another range of brightness', () => {
  const device: ApiDevice = structuredClone(fakeDevices()[0].device);
  const capability = device.capabilities!.find(
    c => c.instance === 'brightness',
  )!;
  capability.parameters = { range: { min: 1, max: 254 } };

  it.each([
    [1, 3],
    [50, 127],
    [100, 254],
  ])('converts %s%% to %s and back', (brightness, value) => {
    expect(toCommands(device, { brightness }, true)).toEqual([
      { type: capability.type, instance: 'brightness', value },
    ]);
    expect(
      toState(device, [
        { type: capability.type, instance: 'brightness', state: { value } },
      ]).brightness,
    ).toBe(brightness);
  });
});

it('uses the model for a light without a name', () => {
  const { device } = fakeDevices()[0];
  expect(toLight({ ...device, deviceName: ' ' }).name).toBe('H6199');
});
