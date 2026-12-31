import { toKasaDevice } from './toDevice';

const device = {
  deviceId: '00:00:5e:00:53:31',
  name: 'Lamp',
  protected: false,
  reachable: true,
};

it('gives a dimmer the capability light, and the rest switch', () => {
  expect(toKasaDevice({ ...device, type: 'dimmer', model: 'HS220' })).toEqual({
    deviceId: device.deviceId,
    name: 'Lamp',
    type: 'dimmer',
    model: 'HS220',
    capabilities: { light: { brightness: true, color: false } },
  });
  for (const type of ['plug', 'power-strip', 'switch'] as const) {
    expect(toKasaDevice({ ...device, type })).toEqual({
      deviceId: device.deviceId,
      name: 'Lamp',
      type,
      capabilities: { switch: {} },
    });
  }
});
