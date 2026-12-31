import { groupByType } from './groupByType';

describe('groupByType', () => {
  it('groups by type or kind, with what is missing last', () => {
    const items = [
      { ref: 'user:default/ada', title: 'Ada' },
      { ref: 'resource:default/lamp', title: 'Lamp', type: 'kasa-light' },
      { ref: 'resource:default/gone', title: 'gone', isMissing: true },
      { ref: 'component:default/site', title: 'Site', type: 'website' },
      { ref: 'resource:default/spot', title: 'Spot', type: 'kasa-light' },
    ];
    expect(
      groupByType(items).map(({ title, items: grouped }) => [
        title,
        ...grouped.map(item => item.title),
      ]),
    ).toEqual([
      ['Kasa light', 'Lamp', 'Spot'],
      ['User', 'Ada'],
      ['Website', 'Site'],
      ['Unknown', 'gone'],
    ]);
    expect(groupByType([])).toEqual([]);
  });
});
