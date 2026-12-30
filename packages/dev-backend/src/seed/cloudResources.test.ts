import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { CloudResourcesProcessor } from '@beverts312/backstage-plugin-catalog-backend-module-cloud-resources';
import {
  CLOUD_RESOURCE_TYPES,
  CLOUD_VENDORS,
} from '@beverts312/backstage-plugin-cloud-resources-common';
import {
  CatalogProcessorResult,
  parseEntityYaml,
} from '@backstage/plugin-catalog-node';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const example = (name: string) => ({
  type: 'file',
  target: resolve(__dirname, '../../examples', name),
});
const location = example('cloud-resources.yaml');

function loadEntities(from = location): Entity[] {
  const parsed = [...parseEntityYaml(readFileSync(from.target), from)];
  return parsed.map(result => {
    if (result.type !== 'entity') {
      throw new Error(`Not an entity: ${JSON.stringify(result)}`);
    }
    return result.entity;
  });
}

describe('cloud resources seed data', () => {
  const entities = loadEntities();
  const results: CatalogProcessorResult[] = [];
  const processor = new CloudResourcesProcessor();

  beforeAll(async () => {
    for (const entity of entities) {
      await processor.postProcessEntity(entity, location, r => results.push(r));
    }
  });

  it('loads without processing errors', () => {
    expect(results.filter(r => r.type === 'error')).toEqual([]);
  });

  it('only has resources, with unique names and owners', () => {
    expect(entities.every(e => e.kind === 'Resource')).toBe(true);
    const names = entities.map(e => e.metadata.name);
    expect(new Set(names).size).toBe(names.length);
    expect(entities.every(e => typeof e.spec?.owner === 'string')).toBe(true);
  });

  it.each(CLOUD_RESOURCE_TYPES)('has a %s', type => {
    expect(entities.some(e => e.spec?.type === type)).toBe(true);
  });

  it.each(['aws', 'google', 'cloudflare', 'github'])(
    'has %s resources',
    vendor => {
      expect(CLOUD_VENDORS[vendor]).toBeDefined();
      expect(entities.some(e => e.spec?.vendor === vendor)).toBe(true);
    },
  );

  it('points every relation at an entity in the seed data', () => {
    // A component can mount a file system.
    const refs = new Set(
      [...entities, ...loadEntities(example('catalog.yaml'))].map(e =>
        stringifyEntityRef(e),
      ),
    );
    const targets = results.flatMap(r =>
      r.type === 'relation'
        ? [r.relation.source, r.relation.target].map(t =>
            `${t.kind}:${t.namespace}/${t.name}`.toLowerCase(),
          )
        : [],
    );
    const dangling = targets.filter(t => !refs.has(t));
    expect([...new Set(dangling)]).toEqual([]);
  });

  it('points every plain dependency at a resource in the seed data', () => {
    const refs = new Set(entities.map(e => stringifyEntityRef(e)));
    const dependencies = [
      ...entities,
      ...loadEntities(example('catalog.yaml')),
    ].flatMap(e => (e.spec?.dependsOn as string[] | undefined) ?? []);
    expect(dependencies).not.toEqual([]);
    expect(dependencies.filter(ref => !refs.has(ref))).toEqual([]);
  });

  it('has account hierarchies of more than one level', () => {
    const accounts = new Map(
      entities
        .filter(e => e.spec?.type === 'account')
        .map(e => [e.metadata.name, e]),
    );
    const depth = (name: string): number => {
      const parent = accounts.get(name)?.spec?.parent;
      return typeof parent === 'string' ? 1 + depth(parent) : 0;
    };
    expect(Math.max(...[...accounts.keys()].map(depth))).toBeGreaterThanOrEqual(
      2,
    );
  });

  it('has an expired certificate and one that is not', () => {
    const certs = entities.filter(e => e.spec?.type === 'certificate');
    const times = certs.map(e => Date.parse(String(e.spec?.expiresAt)));
    expect(times.some(t => t < Date.now())).toBe(true);
    expect(times.some(t => t > Date.now() + 365 * 86_400_000)).toBe(true);
  });
});
