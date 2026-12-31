import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { CatalogProcessorResult } from '@backstage/plugin-catalog-node';
import { DeviceProcessor } from './DeviceProcessor';

const processor = new DeviceProcessor();

const device = (spec: object = {}, namespace?: string): Entity => ({
  apiVersion: 'smart-home.beverts312.io/v1alpha1',
  kind: 'Device',
  metadata: { name: 'Lamp', namespace },
  spec: {
    type: 'light',
    owner: 'home',
    provider: 'hue',
    deviceId: '1',
    capabilities: ['light'],
    ...spec,
  },
});
const other: Entity = { ...device(), apiVersion: 'example.com/v1' };

async function run(entity: Entity) {
  const results: CatalogProcessorResult[] = [];
  await processor.postProcessEntity(
    entity,
    { type: 'url', target: 'https://example.com/x' },
    r => results.push(r),
  );
  return {
    relations: results.flatMap(r =>
      r.type === 'relation'
        ? `${stringifyEntityRef(r.relation.source)} ${
            r.relation.type
          } ${stringifyEntityRef(r.relation.target)}`
        : [],
    ),
    errors: results.flatMap(r => (r.type === 'error' ? r.error.message : [])),
  };
}

describe('validateEntityKind', () => {
  it('accepts valid devices, and leaves other kinds to others', async () => {
    await expect(processor.validateEntityKind(device())).resolves.toBe(true);
    await expect(processor.validateEntityKind(other)).resolves.toBe(false);
  });

  it('says everything that is wrong with a device', async () => {
    await expect(
      processor.validateEntityKind(device({ type: 'x', provider: '' })),
    ).rejects.toThrow(/^Invalid device: spec\.type: .*; spec\.provider: /);
  });
});

describe('postProcessEntity', () => {
  it("relates a device, in the device's namespace", async () => {
    expect(
      await run(
        device(
          { system: 'lights', dependsOn: ['bridge', 'resource:x/y'] },
          'a',
        ),
      ),
    ).toEqual({
      errors: [],
      relations: [
        'device:a/lamp ownedBy group:a/home',
        'group:a/home ownerOf device:a/lamp',
        'device:a/lamp partOf system:a/lights',
        'system:a/lights hasPart device:a/lamp',
        'device:a/lamp dependsOn device:a/bridge',
        'device:a/bridge dependencyOf device:a/lamp',
        'device:a/lamp dependsOn resource:x/y',
        'resource:x/y dependencyOf device:a/lamp',
      ],
    });
  });

  it('does nothing to other entities', async () => {
    expect(await run(other)).toEqual({ relations: [], errors: [] });
  });

  it('refuses a device that depends on itself', async () => {
    const { errors, relations } = await run(device({ dependsOn: ['lamp'] }));
    expect(errors).toEqual([
      "spec.dependsOn.0: A device can't depend on itself",
    ]);
    expect(relations).toHaveLength(2);
  });
});
