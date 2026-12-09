import {
  MAX_ALIASES_PER_TERM,
  MAX_ALIAS_LENGTH,
  MAX_COMMENT_LENGTH,
  MAX_RELATED_TERMS,
  MAX_TERM_DEFINITION_LENGTH,
  MAX_TERM_NAME_LENGTH,
} from '@beverts312/backstage-plugin-glossary-common';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { spec } from './openapi';

describe('OpenAPI spec', () => {
  it('matches the generated code; run `yarn generate` if this fails', () => {
    const yaml = parse(
      readFileSync(resolve(__dirname, 'openapi.yaml'), 'utf8'),
    );
    expect(spec).toEqual(yaml);
  });

  it('uses the limits shared with glossary-common', () => {
    const { schemas } = spec.components;
    const termInput = schemas.TermInput.properties;

    expect(termInput.name.maxLength).toBe(MAX_TERM_NAME_LENGTH);
    expect(termInput.definition.maxLength).toBe(MAX_TERM_DEFINITION_LENGTH);
    expect(termInput.aliases.maxItems).toBe(MAX_ALIASES_PER_TERM);
    expect(termInput.relatedTermIds.maxItems).toBe(MAX_RELATED_TERMS);
    expect(schemas.TermAlias.properties.alias.maxLength).toBe(MAX_ALIAS_LENGTH);
    expect(schemas.ChangeRequestInput.properties.comment.maxLength).toBe(
      MAX_COMMENT_LENGTH,
    );
    expect(schemas.ChangeRequestReview.properties.comment.maxLength).toBe(
      MAX_COMMENT_LENGTH,
    );
  });
});
