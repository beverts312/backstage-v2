import { normalizeMacAddress, parseAddress } from './address';

it('parseAddress reads a host with or without a port', () => {
  expect(parseAddress('192.0.2.31')).toEqual({
    host: '192.0.2.31',
    port: 9999,
  });
  expect(parseAddress('Plug.example.com:1234')).toEqual({
    host: 'plug.example.com',
    port: 1234,
  });
  for (const value of ['http://192.0.2.31', '192.0.2.31:99999', '']) {
    expect(parseAddress(value)).toBeUndefined();
  }
});

it('normalizeMacAddress reads what devices and people write', () => {
  for (const value of [
    '00:00:5E:00:53:31',
    '00-00-5e-00-53-31',
    '00005E005331',
  ]) {
    expect(normalizeMacAddress(value)).toBe('00:00:5e:00:53:31');
  }
  for (const value of ['00:00-5e:00:53:31', '00:00:5e:00:53', '']) {
    expect(normalizeMacAddress(value)).toBeUndefined();
  }
});
