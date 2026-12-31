import { FloorPlanItem } from '../FloorPlan';
import {
  getItemType,
  getItemVendor,
  getOptions,
  isShown,
  ItemFilter,
} from './itemFilter';

const item = (
  type?: string,
  annotations?: Record<string, string>,
): FloorPlanItem => ({
  ref: 'resource:default/thing',
  title: 'Thing',
  type,
  annotations,
});

describe('getItemType', () => {
  it('is without the vendor, or else the kind', () => {
    expect(getItemType(item('hue-light'))).toBe('Light');
    expect(getItemType(item('govee-light'))).toBe('Light');
    expect(getItemType(item('ubiquiti-access-point'))).toBe('Access point');
    expect(getItemType(item('ring-doorbell'))).toBe('Doorbell');
    expect(getItemType(item('power-strip'))).toBe('Power strip');
    expect(getItemType(item())).toBe('Resource');
    expect(getItemType({ ...item(), isMissing: true })).toBe('Unknown');
  });
});

describe('getItemVendor', () => {
  it('is by annotation, or else by type', () => {
    expect(getItemVendor(item('hue-light'))).toBe('Philips Hue');
    expect(getItemVendor(item('ring-camera'))).toBe('Ring');
    expect(
      getItemVendor(item('plug', { 'kasa.beverts312.io/device': 'true' })),
    ).toBe('Kasa');
    expect(
      getItemVendor(item('tv', { 'places.beverts312.io/vendor': 'Samsung' })),
    ).toBe('Samsung');
    expect(getItemVendor(item('furniture'))).toBe('Unknown');
  });

  it('is what a device says itself', () => {
    const device = { ...item('light'), ref: 'device:default/lamp' };
    expect(getItemVendor({ ...device, vendor: 'Acme' })).toBe('Acme');
    expect(getItemVendor(device)).toBe('Unknown');
  });

  it('is not Ubiquiti for whatever is on its network', () => {
    expect(
      getItemVendor(
        item('printer', { 'ubiquiti.beverts312.io/client-mac': 'aa' }),
      ),
    ).toBe('Unknown');
  });
});

describe('isShown', () => {
  const shown = (filter: Partial<ItemFilter>) =>
    isShown(item('hue-light'), {
      types: [],
      vendors: [],
      isNone: false,
      ...filter,
    });

  it('needs one of each that is chosen', () => {
    expect(shown({})).toBe(true);
    expect(shown({ types: ['Light', 'Sensor'] })).toBe(true);
    expect(shown({ types: ['Sensor'] })).toBe(false);
    expect(shown({ types: ['Light'], vendors: ['Philips Hue'] })).toBe(true);
    expect(shown({ types: ['Light'], vendors: ['Govee'] })).toBe(false);
    expect(shown({ types: ['Light'], isNone: true })).toBe(false);
  });
});

describe('getOptions', () => {
  it('has each once, with what is chosen, and unknown last', () => {
    expect(getOptions(['Unknown', 'Nest', 'Nest'], ['Zigbee', 'Kasa'])).toEqual(
      ['Kasa', 'Nest', 'Zigbee', 'Unknown'],
    );
  });
});
