import { TermInput } from '@beverts312/backstage-plugin-glossary-common';
import { diffTerm } from './diffTerm';

const base: TermInput = {
  name: 'SLO',
  definition: 'A target for a service.',
  aliases: [
    { alias: 'Objective', kind: 'synonym' },
    { alias: 'SO', kind: 'acronym' },
  ],
  relatedTermIds: ['11111111-1111-4111-8111-111111111111'],
  ownerRef: 'group:default/sre',
};

describe('diffTerm', () => {
  it('finds nothing changed between equal versions', () => {
    const diff = diffTerm(base, base);
    expect(diff.name.changed).toBe(false);
    expect(diff.definition.changed).toBe(false);
    expect(diff.aliases.changed).toBe(false);
    expect(diff.relatedTermIds.changed).toBe(false);
    expect(diff.ownerRef.changed).toBe(false);
  });

  it('compares each field', () => {
    const diff = diffTerm(base, {
      name: 'Service Level Objective',
      definition: 'A goal for a service.',
      aliases: [
        { alias: 'Objective', kind: 'synonym' },
        { alias: 'SO', kind: 'synonym' },
      ],
      relatedTermIds: ['22222222-2222-4222-8222-222222222222'],
      ownerRef: 'group:default/platform',
    });

    expect(diff.name).toEqual({
      before: 'SLO',
      after: 'Service Level Objective',
      changed: true,
    });
    expect(diff.definition.changed).toBe(true);
    expect(diff.definition.parts.filter(p => p.removed)).toEqual([
      expect.objectContaining({ value: 'target' }),
    ]);
    expect(diff.definition.parts.filter(p => p.added)).toEqual([
      expect.objectContaining({ value: 'goal' }),
    ]);
    // A changed kind counts as removed and added again.
    expect(diff.aliases.removed).toEqual([{ alias: 'SO', kind: 'acronym' }]);
    expect(diff.aliases.added).toEqual([{ alias: 'SO', kind: 'synonym' }]);
    expect(diff.aliases.kept).toEqual([
      { alias: 'Objective', kind: 'synonym' },
    ]);
    expect(diff.relatedTermIds).toMatchObject({
      added: ['22222222-2222-4222-8222-222222222222'],
      removed: ['11111111-1111-4111-8111-111111111111'],
      changed: true,
    });
    expect(diff.ownerRef).toMatchObject({
      before: 'group:default/sre',
      after: 'group:default/platform',
      changed: true,
    });
  });

  it('ignores case in related term ids and the owner ref', () => {
    const diff = diffTerm(base, {
      ...base,
      relatedTermIds: base.relatedTermIds.map(id => id.toUpperCase()),
      ownerRef: 'Group:default/SRE',
    });
    expect(diff.relatedTermIds.changed).toBe(false);
    expect(diff.ownerRef.changed).toBe(false);
  });

  it('treats a new term as all added', () => {
    const diff = diffTerm(undefined, base);
    expect(diff.name).toEqual({ after: 'SLO', changed: true });
    expect(diff.definition.parts).toEqual([
      { value: base.definition, added: true, removed: false },
    ]);
    expect(diff.aliases.added).toEqual(base.aliases);
    expect(diff.relatedTermIds.added).toEqual(base.relatedTermIds);
  });

  it('treats a deletion as all removed', () => {
    const diff = diffTerm(base, undefined);
    expect(diff.name).toEqual({ before: 'SLO', changed: true });
    expect(diff.definition.parts).toEqual([
      { value: base.definition, added: false, removed: true },
    ]);
    expect(diff.aliases.removed).toEqual(base.aliases);
    expect(diff.ownerRef).toMatchObject({ before: 'group:default/sre' });
  });
});
