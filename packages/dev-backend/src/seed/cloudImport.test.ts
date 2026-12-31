import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Entity } from '@backstage/catalog-model';
import {
  CatalogProcessorResult,
  parseEntityYaml,
} from '@backstage/plugin-catalog-node';
import { CloudResourcesProcessor } from '@beverts312/backstage-plugin-catalog-backend-module-cloud-resources';
import {
  applyPlanToDirectory,
  discoverResources,
  formatPlan,
  parseImportConfig,
  planImport,
  readRepoFiles,
} from '@beverts312/backstage-plugin-cloud-resources-import';
import { parse } from 'yaml';
import { cloudImportFixtures } from './cloudImportFixtures';

const DIR = resolve(__dirname, '../../examples/cloud-import');
const config = parseImportConfig(
  parse(readFileSync(resolve(DIR, 'cloud-import.yaml'), 'utf8')),
);
const readEntities = () => readRepoFiles(DIR, config.repo.path);

it('has the files that an import of the fixtures makes', async () => {
  const logger = { info: jest.fn(), warn: jest.fn() };
  const discovery = await discoverResources({
    config,
    providers: [cloudImportFixtures],
    logger,
  });
  const files = await readEntities();
  const plan = planImport({ config, discovery, files });
  if (process.env.UPDATE_CLOUD_IMPORT) await applyPlanToDirectory(plan, DIR);
  // With changes, the difference that this shows says what they are.
  expect(formatPlan(plan)).toBe(
    'Cloud resources import plan for example: 0 to create, 0 to update, 0 to delete.\n',
  );
});

it('loads in the catalog', async () => {
  const location = { type: 'file', target: DIR };
  const entities = (await readEntities()).flatMap(({ content }) =>
    [...parseEntityYaml(Buffer.from(content), location)].map(result => {
      if (result.type !== 'entity') {
        throw new Error(`Not an entity: ${JSON.stringify(result)}`);
      }
      return result.entity as Entity;
    }),
  );
  const processor = new CloudResourcesProcessor();
  const results: CatalogProcessorResult[] = [];
  for (const entity of entities) {
    await processor.postProcessEntity(entity, location, r => results.push(r));
  }
  expect(results.filter(r => r.type === 'error')).toEqual([]);

  const names = new Set(entities.map(e => e.metadata.name));
  const targets = results.flatMap(r =>
    r.type === 'relation' ? [r.relation.target.name] : [],
  );
  expect(targets).not.toEqual([]);
  expect(targets.filter(name => !names.has(name))).toEqual([]);
});
