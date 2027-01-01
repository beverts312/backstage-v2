import { Entity } from '@backstage/catalog-model';
import { findDuplicates } from './duplicates';

const person = (
  name: string,
  displayName: string,
  more: { email?: string; phone?: string; url?: string } = {},
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: {
    namespace: 'people',
    name,
    links: more.url ? [{ url: more.url, type: 'social' }] : undefined,
  },
  spec: {
    profile: { displayName, email: more.email },
    memberOf: [],
    details: more.phone ? { phones: [{ number: more.phone }] } : {},
  },
});
const find = (...people: Entity[]) =>
  findDuplicates(people).map(({ people: pair, reasons }) => [
    ...pair.map(({ metadata }) => metadata.name),
    reasons.join(', '),
  ]);

describe('findDuplicates', () => {
  it('finds people by what they have in common, and the fuller one first', () => {
    expect(
      find(
        person('zoe', 'Zoe Obrien'),
        person('zoe-2', "Zoë O'Brien", { email: 'zoe@example.com' }),
        person('z', 'Z', { email: 'Zoe@example.com' }),
        person('kim', 'Kim', { phone: '+1 (303) 555-0123' }),
        person('kimberly', 'Kimberly', { phone: '303-555-0123' }),
        person('sam', 'Sam', { url: 'https://www.github.com/Sam/' }),
        person('samuel', 'Samuel', { url: 'https://github.com/sam' }),
      ),
    ).toEqual([
      ['zoe-2', 'zoe', 'name'],
      ['zoe-2', 'z', 'email'],
      ['kim', 'kimberly', 'phone number'],
      ['sam', 'samuel', 'social profile'],
    ]);
  });

  it('has each pair once, and the likeliest first', () => {
    const email = 'kim@example.com';
    expect(
      find(
        person('a', 'Sam'),
        person('b', 'Sam'),
        person('kim', 'Kim', { email, phone: '303-555-0123' }),
        person('kim-2', 'Kim', { email }),
      ),
    ).toEqual([
      ['kim', 'kim-2', 'name, email'],
      ['a', 'b', 'name'],
    ]);
  });

  it('ignores extensions, and people with nothing in common', () => {
    expect(
      find(
        person('a', 'A', { phone: '123' }),
        person('b', 'B', { phone: '123' }),
      ),
    ).toEqual([]);
  });
});
