import { isKasaDevice, KASA_DEVICE_ID_ANNOTATION } from './entity';

const entity = (type: string, annotations = {}) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name: 'x', annotations },
  spec: { type },
});

describe('isKasaDevice', () => {
  it('needs the type and the annotation', () => {
    const annotations = { [KASA_DEVICE_ID_ANNOTATION]: 'ABC' };
    expect(isKasaDevice(entity('kasa-outlet', annotations))).toBe(true);
    expect(isKasaDevice(entity('kasa-outlet'))).toBe(false);
    expect(isKasaDevice(entity('govee-light', annotations))).toBe(false);
    expect(
      isKasaDevice({ ...entity('kasa-plug', annotations), kind: 'Component' }),
    ).toBe(false);
  });
});
