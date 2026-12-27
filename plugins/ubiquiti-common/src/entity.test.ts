import {
  getAnnotatedUbiquitiSite,
  getUbiquitiDeviceEntityName,
  getUbiquitiSiteEntityRef,
} from './entity';

const annotated = (site?: string) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'tv',
    ...(site !== undefined && {
      annotations: { 'ubiquiti.beverts312.io/site': site },
    }),
  },
});

describe('entity names', () => {
  it('uses what does not change on a rename', () => {
    expect(getUbiquitiSiteEntityRef({ console: 'home', site: 'default' })).toBe(
      'resource:default/ubiquiti-site-home-default',
    );
    expect(
      getUbiquitiDeviceEntityName({
        type: 'access-point',
        macAddress: '00:00:5e:00:53:01',
      }),
    ).toBe('ubiquiti-access-point-00005e005301');
  });
});

describe('getAnnotatedUbiquitiSite', () => {
  it('gives the full ref', () => {
    expect(getAnnotatedUbiquitiSite(annotated())).toBeUndefined();
    for (const value of ['resource:default/home', 'Resource:Home', 'home']) {
      expect(getAnnotatedUbiquitiSite(annotated(value))).toBe(
        'resource:default/home',
      );
    }
  });

  it.each(['', 'resource:', 'component:default/home'])(
    "refuses '%s'",
    value => {
      expect(() => getAnnotatedUbiquitiSite(annotated(value))).toThrow(
        /is not/,
      );
    },
  );
});
