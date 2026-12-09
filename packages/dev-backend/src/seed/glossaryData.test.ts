import { randomUUID } from 'node:crypto';
import { termInputSchema } from '@beverts312/backstage-plugin-glossary-common';
import { seedChangeRequests, seedTerms } from './glossaryData';
import { toInput } from './seedGlossary';

describe('glossary seed data', () => {
  // Filled as the terms are checked, as the seed creates them in order.
  const ids = new Map<string, string>();

  it.each(seedTerms.map(term => [term.name, term] as const))(
    '%s is a valid term relating only to earlier terms',
    (_name, term) => {
      const result = termInputSchema.safeParse(toInput(term, ids));
      expect(result.error?.issues).toBeUndefined();
      ids.set(term.name, randomUUID());
    },
  );

  it('has unique names', () => {
    const names = seedTerms.map(term => term.name);
    expect(new Set(names).size).toBe(names.length);
  });

  const allIds = new Map(seedTerms.map(term => [term.name, randomUUID()]));

  it('proposes valid new terms', () => {
    const proposals = seedChangeRequests.flatMap(request =>
      request.action === 'create' ? [request.proposed] : [],
    );
    for (const proposed of proposals) {
      expect(termInputSchema.safeParse(toInput(proposed, allIds)).success).toBe(
        true,
      );
      expect(allIds.has(proposed.name)).toBe(false);
    }
  });

  it('proposes changes only to seeded terms', () => {
    const terms = seedChangeRequests.flatMap(request =>
      request.action === 'create' ? [] : [request.term],
    );
    expect(terms.filter(term => !allIds.has(term))).toEqual([]);
  });
});
