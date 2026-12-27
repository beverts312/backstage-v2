import { getUbiquitiDeviceType } from './deviceType';

describe('getUbiquitiDeviceType', () => {
  it.each([
    [
      'a router with a switch and Wi-Fi',
      ['switching', 'accessPoint', 'gateway'],
      'router',
    ],
    ['a router', ['gateway'], 'router'],
    ['an access point', ['accessPoint'], 'access-point'],
    [
      'an access point with switch ports',
      ['switching', 'accessPoint'],
      'access-point',
    ],
    ['a switch', ['switching'], 'switch'],
    ['a device with no known feature', ['somethingNew'], undefined],
    ['a device with no features', [], undefined],
  ])('classifies %s', (_, features, type) => {
    expect(getUbiquitiDeviceType(features)).toBe(type);
  });
});
