import { compareControlIds, frameworkContentSchema } from './frameworks';

const control = { id: 'CC6.1 (a)', name: 'Access', description: '' };

const errorsOf = (controls: object[]) =>
  frameworkContentSchema
    .safeParse({ name: 'Example', description: '', controls })
    .error?.issues.map(({ path }) => path.join('.')) ?? [];

describe('frameworkContentSchema', () => {
  it('takes the IDs that frameworks use', () => {
    expect(errorsOf([{ ...control, policies: ['A', 'B'] }])).toEqual([]);
  });

  it('refuses duplicates, whatever their case', () => {
    expect(
      errorsOf([
        { ...control, policies: ['A', 'a'] },
        { ...control, id: 'cc6.1 (A)', policies: [] },
      ]),
    ).toEqual(['controls.0.policies.1', 'controls.1.id']);
  });
});

it('sorts the IDs of controls by their numbers', () => {
  expect(['A.10', 'A.9', 'A.9.1', 'A.1'].sort(compareControlIds)).toEqual([
    'A.1',
    'A.9',
    'A.9.1',
    'A.10',
  ]);
});
