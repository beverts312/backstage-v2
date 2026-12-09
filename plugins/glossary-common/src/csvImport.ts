import { MAX_RELATED_TERMS } from './constants';
import { normalizeTermName } from './normalize';
import { TermAlias, TermImportError } from './schema/openapi';
import { termInputSchema } from './validation';

/**
 * The columns of a glossary import CSV, in the order of the template.
 * `name`, `definition` and `owner` are required; the others may be left
 * out or blank. `acronyms`, `synonyms` and `related` hold several values
 * separated by {@link GLOSSARY_CSV_LIST_SEPARATOR}.
 *
 * @public
 */
export const GLOSSARY_CSV_COLUMNS = [
  'name',
  'definition',
  'owner',
  'acronyms',
  'synonyms',
  'related',
] as const;

/**
 * A column of a glossary import CSV.
 *
 * @public
 */
export type GlossaryCsvColumn = (typeof GLOSSARY_CSV_COLUMNS)[number];

const REQUIRED_COLUMNS: GlossaryCsvColumn[] = ['name', 'definition', 'owner'];

/**
 * Separates the values in the `acronyms`, `synonyms` and `related` columns.
 *
 * @public
 */
export const GLOSSARY_CSV_LIST_SEPARATOR = ';';

/**
 * Maximum number of terms in one import.
 *
 * @public
 */
export const MAX_IMPORT_ROWS = 1000;

/**
 * Maximum length of an import CSV, in characters.
 *
 * @public
 */
export const MAX_IMPORT_CSV_LENGTH = 2_000_000;

/**
 * A CSV with the header and one example row, for users to start from.
 *
 * @public
 */
export const GLOSSARY_CSV_TEMPLATE = formatCsv([
  [...GLOSSARY_CSV_COLUMNS],
  [
    'Service Level Objective',
    'A target value for a **service level indicator**.',
    'group:default/sre',
    'SLO',
    'reliability target',
    'Service Level Indicator',
  ],
]);

/**
 * A term read from an import CSV, validated on its own. Related terms are
 * still names: the backend resolves them against the other rows and the
 * existing terms.
 *
 * @public
 */
export interface GlossaryImportRow {
  /** The row number in the file, counting the header as row 1. */
  row: number;
  name: string;
  definition: string;
  ownerRef: string;
  aliases: TermAlias[];
  /** Names of related terms, as written in the file. */
  related: string[];
}

/**
 * The result of {@link parseGlossaryCsv}.
 *
 * @public
 */
export interface GlossaryCsvParseResult {
  rows: GlossaryImportRow[];
  errors: TermImportError[];
}

/**
 * Reads and validates a glossary import CSV. Each row is checked with the
 * same rules as {@link termInputSchema}, and rows are checked against each
 * other: no two rows may share a name, and no name or alias may be used by
 * two rows. Checks against the terms already in the glossary are left to
 * the backend.
 *
 * Fully blank rows are skipped. Rows with errors are left out of `rows`.
 *
 * @public
 */
export function parseGlossaryCsv(text: string): GlossaryCsvParseResult {
  const errors: TermImportError[] = [];
  if (text.length > MAX_IMPORT_CSV_LENGTH) {
    return {
      rows: [],
      errors: [
        {
          message: `The file is larger than ${MAX_IMPORT_CSV_LENGTH} characters`,
        },
      ],
    };
  }

  let records: string[][];
  try {
    records = parseCsv(text);
  } catch (error) {
    return { rows: [], errors: [{ message: (error as Error).message }] };
  }

  const header = records[0];
  if (!header || header.every(cell => cell.trim() === '')) {
    return { rows: [], errors: [{ message: 'The file is empty' }] };
  }

  const columns = readHeader(header, errors);
  if (errors.length > 0) {
    return { rows: [], errors };
  }

  const dataRecords = records
    .map((cells, index) => ({ cells, row: index + 1 }))
    .slice(1)
    .filter(({ cells }) => cells.some(cell => cell.trim() !== ''));
  if (dataRecords.length === 0) {
    return { rows: [], errors: [{ message: 'The file has no terms' }] };
  }
  if (dataRecords.length > MAX_IMPORT_ROWS) {
    return {
      rows: [],
      errors: [
        {
          message: `The file has ${dataRecords.length} terms; at most ${MAX_IMPORT_ROWS} can be imported at once`,
        },
      ],
    };
  }

  const rows: GlossaryImportRow[] = [];
  // Normalised name or alias -> the row and column that first used it.
  const claimed = new Map<string, { row: number; name: string }>();

  for (const { cells, row } of dataRecords) {
    if (cells.length > header.length) {
      errors.push({
        row,
        message: `Has ${cells.length} values but the header has ${header.length} columns`,
      });
      continue;
    }
    const value = (column: GlossaryCsvColumn) => {
      const index = columns.get(column);
      return index === undefined ? '' : cells[index] ?? '';
    };

    const rowErrors: TermImportError[] = [];
    const parsed = readRow(row, value, rowErrors);
    if (parsed) {
      for (const [name, field] of [
        [parsed.name, 'name'],
        ...parsed.aliases.map(
          ({ alias, kind }) =>
            [alias, kind === 'acronym' ? 'acronyms' : 'synonyms'] as const,
        ),
      ] as Array<[string, GlossaryCsvColumn]>) {
        const other = claimed.get(normalizeTermName(name));
        if (other) {
          rowErrors.push({
            row,
            field,
            message:
              field === 'name' &&
              normalizeTermName(other.name) === normalizeTermName(name)
                ? `"${name}" is already a term on row ${other.row}`
                : `"${name}" is already used by "${other.name}" on row ${other.row}`,
          });
        }
      }
    }

    if (rowErrors.length > 0 || !parsed) {
      errors.push(...rowErrors);
      continue;
    }
    claimed.set(normalizeTermName(parsed.name), { row, name: parsed.name });
    for (const { alias } of parsed.aliases) {
      claimed.set(normalizeTermName(alias), { row, name: parsed.name });
    }
    rows.push(parsed);
  }

  return { rows, errors };
}

function readHeader(
  header: string[],
  errors: TermImportError[],
): Map<GlossaryCsvColumn, number> {
  const columns = new Map<GlossaryCsvColumn, number>();
  header.forEach((cell, index) => {
    const name = cell.trim().toLocaleLowerCase('en-US');
    if (!(GLOSSARY_CSV_COLUMNS as readonly string[]).includes(name)) {
      errors.push({
        row: 1,
        message: `Unknown column "${cell}"; expected ${GLOSSARY_CSV_COLUMNS.join(
          ', ',
        )}`,
      });
      return;
    }
    const column = name as GlossaryCsvColumn;
    if (columns.has(column)) {
      errors.push({
        row: 1,
        field: column,
        message: `Column "${column}" appears more than once`,
      });
      return;
    }
    columns.set(column, index);
  });
  for (const column of REQUIRED_COLUMNS) {
    if (!columns.has(column)) {
      errors.push({
        row: 1,
        field: column,
        message: `Missing the "${column}" column`,
      });
    }
  }
  return columns;
}

function readRow(
  row: number,
  value: (column: GlossaryCsvColumn) => string,
  errors: TermImportError[],
): GlossaryImportRow | undefined {
  const acronyms = splitList(value('acronyms'));
  const synonyms = splitList(value('synonyms'));
  const aliases: TermAlias[] = [
    ...acronyms.map(alias => ({ alias, kind: 'acronym' as const })),
    ...synonyms.map(alias => ({ alias, kind: 'synonym' as const })),
  ];

  const result = termInputSchema.safeParse({
    name: value('name'),
    definition: value('definition'),
    ownerRef: value('owner'),
    aliases,
  });
  if (!result.success) {
    for (const issue of result.error.issues) {
      const [first, index] = issue.path;
      let field: GlossaryCsvColumn | undefined;
      if (first === 'name' || first === 'definition') {
        field = first;
      } else if (first === 'ownerRef') {
        field = 'owner';
      } else if (first === 'aliases') {
        field =
          typeof index === 'number' && index >= acronyms.length
            ? 'synonyms'
            : 'acronyms';
      }
      const message =
        first === 'aliases' && issue.path.length === 1
          ? issue.message.replace(/array/i, 'list of acronyms and synonyms')
          : issue.message;
      errors.push({ row, field, message });
    }
  }

  const related = splitList(value('related'));
  const name = result.success ? result.data.name : value('name').trim();
  const seen = new Set<string>();
  for (const relatedName of related) {
    const normalized = normalizeTermName(relatedName);
    if (normalized === '') {
      errors.push({
        row,
        field: 'related',
        message: `Related term "${relatedName}" must contain a letter or digit`,
      });
    } else if (normalized === normalizeTermName(name)) {
      errors.push({
        row,
        field: 'related',
        message: 'A term cannot be related to itself',
      });
    } else if (seen.has(normalized)) {
      errors.push({
        row,
        field: 'related',
        message: `Related term "${relatedName}" is listed more than once`,
      });
    }
    seen.add(normalized);
  }
  if (related.length > MAX_RELATED_TERMS) {
    errors.push({
      row,
      field: 'related',
      message: `At most ${MAX_RELATED_TERMS} related terms are allowed`,
    });
  }

  if (!result.success || errors.length > 0) {
    return undefined;
  }
  return {
    row,
    name: result.data.name,
    definition: result.data.definition,
    ownerRef: result.data.ownerRef,
    aliases: result.data.aliases,
    related,
  };
}

function splitList(value: string): string[] {
  return value
    .split(GLOSSARY_CSV_LIST_SEPARATOR)
    .map(item => item.trim())
    .filter(item => item !== '');
}

/**
 * Parses CSV text as RFC 4180: fields separated by commas, records by CRLF
 * or LF, and fields optionally quoted with `"`, with `""` for a quote
 * inside. A leading byte order mark is ignored.
 */
function parseCsv(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;
  let fieldStarted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  const endField = () => {
    record.push(field);
    field = '';
    fieldStarted = false;
  };
  const endRecord = () => {
    endField();
    records.push(record);
    record = [];
  };

  while (i < text.length) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i += 1;
        const next = text[i];
        if (
          next !== undefined &&
          next !== ',' &&
          next !== '\n' &&
          next !== '\r'
        ) {
          throw new Error(
            `Unexpected character after a closing quote on line ${lineOf(
              text,
              i,
            )}`,
          );
        }
        continue;
      }
      field += char;
      i += 1;
      continue;
    }
    if (char === '"' && !fieldStarted && field === '') {
      quoted = true;
      fieldStarted = true;
      i += 1;
    } else if (char === ',') {
      endField();
      i += 1;
    } else if (char === '\r' || char === '\n') {
      endRecord();
      i += char === '\r' && text[i + 1] === '\n' ? 2 : 1;
    } else {
      field += char;
      fieldStarted = true;
      i += 1;
    }
  }
  if (quoted) {
    throw new Error('A quoted value is not closed before the end of the file');
  }
  if (fieldStarted || field !== '' || record.length > 0) {
    endRecord();
  }
  return records;
}

function lineOf(text: string, index: number) {
  return text.slice(0, index).split(/\r\n|\r|\n/).length;
}

function formatCsv(records: string[][]): string {
  return records
    .map(record =>
      record
        .map(value =>
          /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value,
        )
        .join(','),
    )
    .join('\n')
    .concat('\n');
}
