import { normalizeMacAddress } from './macAddress';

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
