import { JsonValue } from '@backstage/config';
import { mockServices } from '@backstage/backend-test-utils';
import { Labels, readProtectedLabels } from './labels';

const TEAM = 'group:default/team-a';

describe('readProtectedLabels', () => {
  const read = (labels: JsonValue) =>
    readProtectedLabels(
      mockServices.rootConfig({ data: { pages: { labels } } }),
    );

  it('reads labels, lowercasing owners', () => {
    expect(
      read([
        { name: 'news', ownerRef: 'Group:default/Team-A', description: 'd' },
      ]),
    ).toEqual([{ name: 'news', ownerRef: TEAM, description: 'd' }]);
  });

  it('reads no labels when none are configured', () => {
    expect(readProtectedLabels(mockServices.rootConfig({ data: {} }))).toEqual(
      [],
    );
  });

  it('rejects bad names, owners and duplicates', () => {
    expect(() => read([{ name: 'Bad Name', ownerRef: TEAM }])).toThrow(
      /pages.labels\[0\].name/,
    );
    expect(() =>
      read([{ name: 'a', ownerRef: 'component:default/x' }]),
    ).toThrow(/pages.labels\[0\].ownerRef/);
    expect(() =>
      read([
        { name: 'a', ownerRef: TEAM },
        { name: 'a', ownerRef: TEAM },
      ]),
    ).toThrow(/twice/);
  });
});

describe('Labels', () => {
  const labels = new Labels([{ name: 'news', ownerRef: TEAM }]);

  it('lets owners change protected labels, and anyone change standard ones', () => {
    expect(() =>
      labels.assertCanChange([], ['news', 'ops'], [TEAM]),
    ).not.toThrow();
    expect(() => labels.assertCanChange([], ['ops'], [])).not.toThrow();
    expect(() =>
      labels.assertCanChange(['news'], ['news', 'ops'], []),
    ).not.toThrow();
  });

  it('refuses others adding or removing protected labels', () => {
    expect(() => labels.assertCanChange([], ['news'], [])).toThrow(/news/);
    expect(() => labels.assertCanChange(['news'], [], [])).toThrow(/news/);
  });
});
