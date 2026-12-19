import { createMappingRegistry } from './mappings';
import { ResourceMapping } from './types';

const logger = { info: jest.fn(), warn: jest.fn() };

const mappings = [
  { vendor: 'aws', type: 'bucket', managedFields: ['versioning'] },
  { vendor: 'aws', type: 'vm', managedFields: ['machineType'], optIn: true },
  { vendor: 'cloudflare', type: 'dns-zone', managedFields: ['domain'] },
] as ResourceMapping[];

describe('createMappingRegistry', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns the core fields plus the mapping fields', () => {
    const registry = createMappingRegistry(mappings);
    expect(registry.managedFields('AWS', 'bucket')).toEqual([
      'type',
      'vendor',
      'externalId',
      'account',
      'region',
      'versioning',
    ]);
    expect(registry.managedFields('aws', 'queue')).toBeUndefined();
  });

  it('skips types the installed common package does not know', () => {
    const registry = createMappingRegistry(
      [
        ...mappings,
        { vendor: 'aws', type: 'teleporter', managedFields: [] } as any,
      ],
      logger,
    );
    expect(registry.get('aws', 'teleporter')).toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('teleporter'),
    );
  });

  it('refuses two mappings for one vendor and type', () => {
    expect(() => createMappingRegistry([mappings[0], mappings[0]])).toThrow(
      /Two mappings for aws bucket/,
    );
  });

  it('discovers every type but the opt-in ones by default', () => {
    const registry = createMappingRegistry(mappings);
    expect(registry.typesFor({ vendor: 'aws' })).toEqual(['bucket']);
  });

  it('uses the source types, which turn on opt-in types', () => {
    const registry = createMappingRegistry(mappings, logger);
    expect(
      registry.typesFor({ vendor: 'aws', types: ['vm', 'queue'] }),
    ).toEqual(['vm']);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('"queue"'),
    );
  });
});
