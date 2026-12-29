import { isKasaDevice, KASA_DEVICE_ANNOTATION } from './entity';

const entity = (annotations?: Record<string, string>) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name: 'x', annotations },
});

describe('isKasaDevice', () => {
  it('needs the annotation', () => {
    expect(isKasaDevice(entity({ [KASA_DEVICE_ANNOTATION]: 'true' }))).toBe(
      true,
    );
    expect(isKasaDevice(entity({ [KASA_DEVICE_ANNOTATION]: 'false' }))).toBe(
      false,
    );
    expect(isKasaDevice(entity())).toBe(false);
  });
});
