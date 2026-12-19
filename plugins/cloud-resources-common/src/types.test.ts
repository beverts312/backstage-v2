import { CLOUD_RESOURCE_TYPES, isCloudResourceType } from './types';

describe('isCloudResourceType', () => {
  it('lists the 22 types', () => {
    expect(CLOUD_RESOURCE_TYPES).toHaveLength(22);
  });

  it.each(CLOUD_RESOURCE_TYPES)('accepts %s', type => {
    expect(isCloudResourceType(type)).toBe(true);
  });

  it.each(['website', 'Bucket', '', undefined, 42, null])(
    'rejects %p',
    value => {
      expect(isCloudResourceType(value)).toBe(false);
    },
  );
});
