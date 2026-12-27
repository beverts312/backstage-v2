import { isRandomizedMacAddress, normalizeMacAddress } from './macAddress';

describe('normalizeMacAddress', () => {
  it.each(['00:00:5E:00:53:01', '00-00-5e-00-53-01', ' 00005e005301 '])(
    'reads %s',
    value => {
      expect(normalizeMacAddress(value)).toBe('00:00:5e:00:53:01');
    },
  );

  it.each([
    '',
    '00:00:5e:00:53',
    '00:00:5e:00:53:01:02',
    '00:00-5e:00:53:01',
    '00:00:5g:00:53:01',
  ])('refuses "%s"', value => {
    expect(normalizeMacAddress(value)).toBeUndefined();
  });
});

describe('isRandomizedMacAddress', () => {
  it.each([
    ['00:00:5e:00:53:01', false],
    ['ec:b5:fa:00:00:01', false],
    ['02:00:5e:00:53:14', true],
    ['da:a1:19:00:00:01', true],
    ['3e:00:00:00:00:01', true],
    ['20:02:02:02:02:02', false],
  ])('%s: %s', (macAddress, expected) => {
    expect(isRandomizedMacAddress(macAddress)).toBe(expected);
  });
});
