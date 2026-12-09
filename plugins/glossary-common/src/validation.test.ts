import { TermInput } from './schema/openapi';
import { termInputSchema, ValidatedTermInput } from './validation';

const RELATED_ID = '4f6c1c2e-8a52-4b0e-9a63-1f0d6f2b7c11';

const validInput = {
  name: 'Service Level Objective',
  definition: 'A target value for a **service level indicator**.',
  aliases: [{ alias: 'SLO', kind: 'acronym' as const }],
  relatedTermIds: [RELATED_ID],
  ownerRef: 'group:sre',
};

function issues(input: unknown) {
  const result = termInputSchema.safeParse(input);
  if (result.success) {
    return [];
  }
  return result.error.issues.map(issue => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
}

describe('termInputSchema', () => {
  it('accepts a valid term and normalises it', () => {
    expect(
      termInputSchema.parse({
        ...validInput,
        name: '  Service Level Objective ',
        relatedTermIds: [RELATED_ID.toUpperCase()],
        ownerRef: 'Group:SRE',
      }),
    ).toEqual({ ...validInput, ownerRef: 'group:default/sre' });
  });

  it('defaults aliases and related terms to empty lists', () => {
    const { aliases, relatedTermIds, ...rest } = validInput;
    expect(termInputSchema.parse(rest)).toMatchObject({
      aliases: [],
      relatedTermIds: [],
    });
  });

  it('produces values that match the OpenAPI TermInput type', () => {
    const value: TermInput = termInputSchema.parse(validInput);
    const back: ValidatedTermInput = value;
    expect(back).toBeDefined();
  });

  it('rejects unknown fields', () => {
    expect(issues({ ...validInput, slug: 'slo' })).toHaveLength(1);
  });

  it.each([
    ['', 'name'],
    ['   ', 'name'],
    ['...', 'name'],
    ['x'.repeat(201), 'name'],
  ])('rejects the name %j', (name, path) => {
    expect(issues({ ...validInput, name })).toEqual([
      expect.objectContaining({ path }),
    ]);
  });

  it('rejects a blank or oversized definition', () => {
    expect(issues({ ...validInput, definition: ' \n ' })).toEqual([
      expect.objectContaining({ path: 'definition' }),
    ]);
    expect(issues({ ...validInput, definition: 'x'.repeat(20_001) })).toEqual([
      expect.objectContaining({ path: 'definition' }),
    ]);
  });

  it('keeps leading whitespace in the definition', () => {
    expect(
      termInputSchema.parse({ ...validInput, definition: '    code' })
        .definition,
    ).toBe('    code');
  });

  it('rejects an alias of an unknown kind', () => {
    expect(
      issues({ ...validInput, aliases: [{ alias: 'SLO', kind: 'nickname' }] }),
    ).toEqual([expect.objectContaining({ path: 'aliases.0.kind' })]);
  });

  it('rejects an alias that matches the name after normalisation', () => {
    expect(
      issues({
        ...validInput,
        aliases: [{ alias: 'service-level objective', kind: 'synonym' }],
      }),
    ).toEqual([expect.objectContaining({ path: 'aliases.0.alias' })]);
  });

  it('rejects duplicate aliases after normalisation', () => {
    expect(
      issues({
        ...validInput,
        aliases: [
          { alias: 'SLO', kind: 'acronym' },
          { alias: 's.l.o.', kind: 'acronym' },
        ],
      }),
    ).toEqual([expect.objectContaining({ path: 'aliases.1.alias' })]);
  });

  it('allows aliases that differ only by a kept symbol', () => {
    expect(
      issues({
        ...validInput,
        name: 'C',
        aliases: [
          { alias: 'C++', kind: 'synonym' },
          { alias: 'C#', kind: 'synonym' },
        ],
      }),
    ).toEqual([]);
  });

  it('rejects too many aliases', () => {
    const aliases = Array.from({ length: 51 }, (_, i) => ({
      alias: `alias ${i}`,
      kind: 'synonym',
    }));
    expect(issues({ ...validInput, aliases })).toEqual([
      expect.objectContaining({ path: 'aliases' }),
    ]);
  });

  it('rejects invalid and duplicate related term IDs', () => {
    expect(issues({ ...validInput, relatedTermIds: ['slo'] })).toEqual([
      expect.objectContaining({ path: 'relatedTermIds.0' }),
    ]);
    expect(
      issues({
        ...validInput,
        relatedTermIds: [RELATED_ID, RELATED_ID.toUpperCase()],
      }),
    ).toEqual([expect.objectContaining({ path: 'relatedTermIds.1' })]);
  });

  it.each(['component:default/api', 'not a ref', ''])(
    'rejects the owner %j',
    ownerRef => {
      expect(issues({ ...validInput, ownerRef })).toEqual([
        expect.objectContaining({ path: 'ownerRef' }),
      ]);
    },
  );

  it('accepts a user owner', () => {
    expect(
      termInputSchema.parse({ ...validInput, ownerRef: 'user:jane.doe' })
        .ownerRef,
    ).toBe('user:default/jane.doe');
  });
});
