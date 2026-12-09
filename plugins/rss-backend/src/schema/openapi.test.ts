import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DEFAULT_ITEMS,
  MAX_ITEMS,
} from '@beverts312/backstage-plugin-rss-common';
import { parse } from 'yaml';
import { spec } from './openapi';

describe('OpenAPI spec', () => {
  it('matches the generated code; run `yarn generate` if this fails', () => {
    const yaml = parse(
      readFileSync(resolve(__dirname, 'openapi.yaml'), 'utf8'),
    );
    expect(spec).toEqual(yaml);
  });

  it('uses the limits shared with rss-common', () => {
    const limit = spec.paths['/feeds/{feedId}/items'].get.parameters[0].schema;
    expect(limit.maximum).toBe(MAX_ITEMS);
    expect(limit.default).toBe(DEFAULT_ITEMS);
  });
});
