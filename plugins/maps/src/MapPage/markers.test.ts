import { Location } from '@beverts312/backstage-plugin-maps-common';
import { groupByPosition, groupMedia, Precision } from './markers';

const at = (
  title: string,
  address: string,
  precision?: Precision,
  type: Location['type'] = 'person',
): Location => ({
  entityRef: `user:people/${title}`,
  title,
  address,
  type,
  position: precision && { latitude: 39.7, longitude: -105, precision },
});
const summaryOf = (locations: Location[]) =>
  groupByPosition(locations).map(({ label, locations: all }) => [
    label,
    ...all.map(({ title }) => title),
  ]);

describe('groupByPosition', () => {
  it('never puts an area and an exact position in one marker', () => {
    expect(
      summaryOf([
        at('house', '1 Main St, Denver', 'address', 'building'),
        at('jane', 'Denver, CO', 'city'),
        at('john', 'Denver, CO', 'city'),
        at('mary', 'Colorado', 'region'),
        at('sam', 'USA', 'country'),
        at('nobody', 'Atlantis'),
      ]),
    ).toEqual([
      ['1 Main St, Denver', 'house'],
      ['In Denver, CO', 'jane', 'john'],
      ['Somewhere in Colorado', 'mary'],
      ['Somewhere in USA', 'sam'],
    ]);
  });

  it("doesn't say that something is in a street that wasn't found", () => {
    const house = at('house', '1 No St, Denver', 'city', 'building');
    expect(summaryOf([house])).toEqual([
      ['1 No St, Denver (found: city)', 'house'],
    ]);
    expect(summaryOf([house, at('jane', 'Denver, CO', 'city')])).toEqual([
      ['In Denver, CO', 'house', 'jane'],
    ]);
  });
});

describe('groupMedia', () => {
  it('has one for each spot, with an ID that says nothing else', () => {
    const asset = (title: string, latitude: number) => ({
      ...{ entityRef: `mediaasset:default/${title}`, title },
      ...{ latitude, longitude: 2 },
    });
    const groups = groupMedia([
      asset('a', 1),
      asset('b', 1.000001),
      asset('c', 1.1),
    ]);
    expect(
      groups.map(({ id, assets }) => [id, ...assets.map(each => each.title)]),
    ).toEqual([
      ['1.00000,2.00000', 'a', 'b'],
      ['1.10000,2.00000', 'c'],
    ]);
  });
});
