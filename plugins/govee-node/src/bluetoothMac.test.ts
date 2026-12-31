import { getGoveeBluetoothMac } from './bluetoothMac';

describe('getGoveeBluetoothMac', () => {
  it.each([
    ['AA:BB:00:00:5E:00:53:01', '00:00:5E:00:53:01'],
    ['aa:bb:00:00:5e:00:53:01', '00:00:5E:00:53:01'],
    ['00:00:5E:00:53:01', undefined],
    ['1234567', undefined],
  ])('of %s is %s', (deviceId, mac) => {
    expect(getGoveeBluetoothMac(deviceId)).toBe(mac);
  });
});
