import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadProviders } from './providers';

const REFERENCE = resolve(
  __dirname,
  '../../cloud-resources/docs/field-reference.md',
);
const VENDORS = ['aws', 'google', 'cloudflare'];

it('documents the fields that the importers own', () => {
  const section = readFileSync(REFERENCE, 'utf8').split('\n## Importing\n')[1];
  const documented = section
    .split('\n')
    .filter(line => line.startsWith('| `'))
    .flatMap(line => {
      const [type, ...cells] = line.split('|').slice(1, -1);
      return cells.flatMap((cell, i) =>
        cell.trim() === '—'
          ? []
          : [
              {
                vendor: VENDORS[i],
                type: type.replace(/`/g, '').trim(),
                fields: [...cell.matchAll(/`(\w+)`/g)].map(m => m[1]).sort(),
                optIn: cell.includes('(opt-in)'),
              },
            ],
      );
    });

  const byId = (a: { vendor: string; type: string }, b: typeof a) =>
    `${a.vendor}/${a.type}`.localeCompare(`${b.vendor}/${b.type}`);
  const actual = loadProviders(VENDORS)
    .flatMap(provider => provider.mappings)
    .map(({ vendor, type, managedFields, optIn = false }) => ({
      vendor,
      type,
      fields: [...managedFields].sort(),
      optIn,
    }));
  expect(documented.sort(byId)).toEqual(actual.sort(byId));
});
