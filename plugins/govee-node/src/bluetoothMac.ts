/**
 * The Bluetooth MAC address in a device ID, which is two bytes and then the
 * address. Govee doesn't document this, and it may not hold for every model.
 * The Wi-Fi address is another one, which Govee doesn't tell.
 *
 * Returns `undefined` for an ID of another form.
 *
 * @public
 */
export function getGoveeBluetoothMac(deviceId: string): string | undefined {
  return /^(?:[0-9a-f]{2}:){2}((?:[0-9a-f]{2}:){5}[0-9a-f]{2})$/i
    .exec(deviceId)?.[1]
    .toLocaleUpperCase('en-US');
}
