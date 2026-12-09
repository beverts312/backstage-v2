import {
  GLOSSARY_CSV_TEMPLATE,
  MAX_IMPORT_ROWS,
  parseGlossaryCsv,
} from './csvImport';

const HEADER = 'name,definition,owner,acronyms,synonyms,related';

describe('parseGlossaryCsv', () => {
  it('reads terms with aliases and related names', () => {
    const result = parseGlossaryCsv(
      [
        HEADER,
        'Service Level Objective,A target.,group:sre,SLO,reliability target; objective,Service Level Indicator',
        'Service Level Indicator,"A measure, of service.",user:ada,SLI,,',
      ].join('\n'),
    );
    expect(result.errors).toEqual([]);
    expect(result.rows).toEqual([
      {
        row: 2,
        name: 'Service Level Objective',
        definition: 'A target.',
        ownerRef: 'group:default/sre',
        aliases: [
          { alias: 'SLO', kind: 'acronym' },
          { alias: 'reliability target', kind: 'synonym' },
          { alias: 'objective', kind: 'synonym' },
        ],
        related: ['Service Level Indicator'],
      },
      {
        row: 3,
        name: 'Service Level Indicator',
        definition: 'A measure, of service.',
        ownerRef: 'user:default/ada',
        aliases: [{ alias: 'SLI', kind: 'acronym' }],
        related: [],
      },
    ]);
  });

  it('handles quotes, multi-line values, CRLF, a BOM and column order', () => {
    const result = parseGlossaryCsv(
      '﻿Owner,Name,Definition\r\ngroup:sre,"The ""SLO""","Line one\r\nline two"\r\n\r\n',
    );
    expect(result.errors).toEqual([]);
    expect(result.rows).toEqual([
      expect.objectContaining({
        row: 2,
        name: 'The "SLO"',
        definition: 'Line one\r\nline two',
        aliases: [],
        related: [],
      }),
    ]);
  });

  it('parses the template', () => {
    expect(parseGlossaryCsv(GLOSSARY_CSV_TEMPLATE)).toMatchObject({
      errors: [],
      rows: [{ name: 'Service Level Objective' }],
    });
  });

  it('counts rows by record, skipping blank ones', () => {
    const result = parseGlossaryCsv(
      `${HEADER}\n,,,,,\nA,"multi\nline",user:a\nB,,user:b\n`,
    );
    expect(result.rows.map(r => r.row)).toEqual([3]);
    expect(result.errors).toEqual([
      expect.objectContaining({ row: 4, field: 'definition' }),
    ]);
  });

  it.each([
    ['', 'The file is empty'],
    [HEADER, 'The file has no terms'],
    ['name,definition,owner\n"open', 'not closed'],
    ['name,definition,owner\n"a"b,c,d', 'after a closing quote on line 2'],
  ])('rejects the file %j', (text, message) => {
    expect(parseGlossaryCsv(text)).toEqual({
      rows: [],
      errors: [{ message: expect.stringContaining(message) }],
    });
  });

  it('checks the header', () => {
    expect(parseGlossaryCsv('name,name,colour\nA,B,C').errors).toEqual([
      {
        row: 1,
        field: 'name',
        message: 'Column "name" appears more than once',
      },
      expect.objectContaining({
        row: 1,
        message: expect.stringContaining('Unknown column "colour"'),
      }),
      {
        row: 1,
        field: 'definition',
        message: 'Missing the "definition" column',
      },
      { row: 1, field: 'owner', message: 'Missing the "owner" column' },
    ]);
  });

  it('limits the number of rows', () => {
    const rows = Array.from(
      { length: MAX_IMPORT_ROWS + 1 },
      (_, i) => `Term ${i},Definition,user:a`,
    );
    expect(
      parseGlossaryCsv(['name,definition,owner', ...rows].join('\n')).errors,
    ).toEqual([{ message: expect.stringContaining('at most 1000') }]);
  });

  it('reports row errors against their columns', () => {
    const result = parseGlossaryCsv(
      [
        HEADER,
        'Good,Fine,user:a,,,',
        ',,component:x,..,,',
        'Loop,Def,user:a,LP,Loop,loop; Good; good',
        'Too,many,user:a,,,,extra',
      ].join('\n'),
    );
    expect(result.rows.map(r => r.name)).toEqual(['Good']);
    expect(result.errors).toEqual([
      expect.objectContaining({ row: 3, field: 'name' }),
      expect.objectContaining({ row: 3, field: 'definition' }),
      expect.objectContaining({ row: 3, field: 'acronyms' }),
      expect.objectContaining({ row: 3, field: 'owner' }),
      expect.objectContaining({ row: 4, field: 'synonyms' }),
      {
        row: 4,
        field: 'related',
        message: 'A term cannot be related to itself',
      },
      {
        row: 4,
        field: 'related',
        message: 'Related term "good" is listed more than once',
      },
      { row: 5, message: 'Has 7 values but the header has 6 columns' },
    ]);
  });

  it('rejects names and aliases used by more than one row', () => {
    const result = parseGlossaryCsv(
      [
        HEADER,
        'Service Level Objective,A,user:a,SLO,,',
        'service-level objective,B,user:a,,,',
        'Other,C,user:a,S.L.O.,,',
        'SLO,D,user:a,,,',
      ].join('\n'),
    );
    expect(result.rows.map(r => r.row)).toEqual([2]);
    expect(result.errors).toEqual([
      {
        row: 3,
        field: 'name',
        message: '"service-level objective" is already a term on row 2',
      },
      {
        row: 4,
        field: 'acronyms',
        message:
          '"S.L.O." is already used by "Service Level Objective" on row 2',
      },
      {
        row: 5,
        field: 'name',
        message: '"SLO" is already used by "Service Level Objective" on row 2',
      },
    ]);
  });
});
