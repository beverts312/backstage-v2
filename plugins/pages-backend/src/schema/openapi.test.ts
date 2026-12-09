import {
  MAX_REVISION_MESSAGE_LENGTH,
  MAX_SLUG_LENGTH,
  MAX_TITLE_LENGTH,
} from '@beverts312/backstage-plugin-pages-common';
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

  it('uses the limits shared with pages-common', () => {
    const { schemas } = spec.components;

    for (const body of [schemas.CreatePageRequest, schemas.UpdatePageRequest]) {
      expect(body.properties.title.maxLength).toBe(MAX_TITLE_LENGTH);
      expect(body.properties.slug.maxLength).toBe(MAX_SLUG_LENGTH);
    }
    const save = schemas.SavePageContentRequest.properties;
    expect(save.title.maxLength).toBe(MAX_TITLE_LENGTH);
    expect(save.message.maxLength).toBe(MAX_REVISION_MESSAGE_LENGTH);
    expect(schemas.RestoreRevisionRequest.properties.message.maxLength).toBe(
      MAX_REVISION_MESSAGE_LENGTH,
    );
  });
});
