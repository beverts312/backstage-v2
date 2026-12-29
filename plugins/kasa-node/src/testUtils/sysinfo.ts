/** Where every fake device says it is. Nothing may ever repeat it. */
export const LATITUDE = 123456;

/** What a device says of itself, with the fields that real ones have. */
export function sysinfo(id: string, more: Record<string, unknown> = {}) {
  return {
    err_code: 0,
    mic_type: 'IOT.SMARTPLUGSWITCH',
    model: 'HS103(US)',
    alias: `Device ${id}`,
    deviceId: id.padEnd(40, '0'),
    mac: `00:00:5E:00:53:${id}`,
    sw_ver: '1.0.3 Build 1',
    hw_ver: '5.0',
    rssi: -50,
    latitude_i: LATITUDE,
    longitude_i: LATITUDE,
    feature: 'TIM',
    relay_state: 0,
    ...more,
  } as Record<string, any>;
}

export function stripSysinfo(
  id: string,
  outlets: number | string[] = 3,
  more: Record<string, unknown> = {},
) {
  const { relay_state: _, ...info } = sysinfo(id, {
    model: 'HS300(US)',
    ...more,
  });
  const names =
    typeof outlets === 'number'
      ? Array.from({ length: outlets }, (_name, i) => `Outlet ${id}-${i + 1}`)
      : outlets;
  return {
    ...info,
    children: names.map((alias, i) => ({
      id: `${info.deviceId}0${i}`,
      alias,
      state: 0,
    })),
  } as Record<string, any>;
}
