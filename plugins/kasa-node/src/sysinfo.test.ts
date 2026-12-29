import { LATITUDE, stripSysinfo, sysinfo } from './__testUtils__/StubKasa';
import { readSysinfo } from './sysinfo';

describe('readSysinfo', () => {
  it.each([
    ['plug', {}],
    ['switch', { model: 'HS200(US)' }],
    ['switch', { model: 'HS210(US)' }],
    ['dimmer', { model: 'HS220(US)', brightness: 25 }],
  ])('knows a %s', (type, more) => {
    expect(readSysinfo(sysinfo('31', more)).type).toBe(type);
  });

  it('reads a plug, and drops the location', () => {
    const info = readSysinfo(sysinfo('31'));
    expect(info).toEqual({
      deviceId: '31'.padEnd(40, '0'),
      type: 'plug',
      name: 'Device 31',
      model: 'HS103',
      macAddress: '00:00:5e:00:53:31',
      firmware: '1.0.3 Build 1',
      hardware: '5.0',
      signalDbm: -50,
      on: false,
      outlets: [],
    });
    expect(JSON.stringify(info)).not.toContain(String(LATITUDE));
  });

  it('completes short IDs of outlets', () => {
    const strip = stripSysinfo('32', 2);
    strip.children[1] = { id: '01', alias: '', state: 1 };
    const info = readSysinfo(strip);
    expect(info).toMatchObject({ type: 'power-strip', on: true });
    expect(info.outlets[1]).toEqual({
      deviceId: `${strip.deviceId}01`,
      commandId: '01',
      name: 'Outlet 2',
      on: true,
    });
  });

  it.each([
    [undefined, /no information/],
    [{ err_code: -1 }, /no information/],
    [sysinfo('31', { mic_type: 'IOT.SMARTBULB' }), /not a plug/],
    [sysinfo('31', { deviceId: undefined }), /no device ID/],
    [sysinfo('31', { deviceId: '../x' }), /no device ID/],
    [sysinfo('31', { relay_state: undefined }), /whether it is on/],
  ])('refuses %#', (reply, message) => {
    expect(() => readSysinfo(reply)).toThrow(message);
  });
});
