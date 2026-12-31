import { Location } from '@beverts312/backstage-plugin-maps-common';
import { groupByPosition, Precision } from './markers';

const at = (
  title: string,
  address: string,
  precision?: Precision,
  type: Location['type'] = 'contact',
): Location => ({
  entityRef: `user:contacts/${title}`,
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
      ['1 No St, Denver (only the city was found)', 'house'],
    ]);
    expect(summaryOf([house, at('jane', 'Denver, CO', 'city')])).toEqual([
      ['In Denver, CO', 'house', 'jane'],
    ]);
  });
});
