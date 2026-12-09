import {
  MAX_EVENT_CATEGORY_LENGTH,
  MAX_EVENT_DESCRIPTION_LENGTH,
  MAX_EVENT_ENTITY_REFS,
  MAX_EVENT_LOCATION_LENGTH,
  MAX_EVENT_RRULE_LENGTH,
  MAX_EVENT_TITLE_LENGTH,
  MAX_EVENT_URL_LENGTH,
} from '@beverts312/backstage-plugin-calendar-common';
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

  it('uses the limits shared with calendar-common', () => {
    const { schemas } = spec.components;
    const input = schemas.EventInput.properties;
    const overrides = schemas.OccurrenceOverrides.properties;

    expect(input.title.maxLength).toBe(MAX_EVENT_TITLE_LENGTH);
    expect(input.description.maxLength).toBe(MAX_EVENT_DESCRIPTION_LENGTH);
    expect(input.location.maxLength).toBe(MAX_EVENT_LOCATION_LENGTH);
    expect(input.url.maxLength).toBe(MAX_EVENT_URL_LENGTH);
    expect(input.category.maxLength).toBe(MAX_EVENT_CATEGORY_LENGTH);
    expect(input.rrule.maxLength).toBe(MAX_EVENT_RRULE_LENGTH);
    expect(input.entityRefs.maxItems).toBe(MAX_EVENT_ENTITY_REFS);
    expect(overrides.title.maxLength).toBe(MAX_EVENT_TITLE_LENGTH);
    expect(overrides.description.maxLength).toBe(MAX_EVENT_DESCRIPTION_LENGTH);
    expect(overrides.location.maxLength).toBe(MAX_EVENT_LOCATION_LENGTH);
    expect(overrides.url.maxLength).toBe(MAX_EVENT_URL_LENGTH);
  });
});
