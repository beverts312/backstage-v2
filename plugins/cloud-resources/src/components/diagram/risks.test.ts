import { Entity } from '@backstage/catalog-model';
import { getRisks } from './risks';

const NOW = new Date('2026-06-01');
const risksOf = (spec: Record<string, unknown>) =>
  getRisks(
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Resource',
      metadata: { name: 'x' },
      spec: spec as Entity['spec'],
    },
    NOW,
  );
const rule = (fields: object) => ({
  type: 'firewall',
  rules: [{ direction: 'ingress', cidrBlocks: ['0.0.0.0/0'], ...fields }],
});

describe('getRisks', () => {
  it.each([
    [{ type: 'bucket', publicAccess: true, encryptionKey: 'k' }, ['public']],
    [{ type: 'bucket', publicAccess: true }, ['public', 'no-encryption-key']],
    [{ type: 'bucket', encryptionKey: 'k' }, []],
    [{ type: 'warehouse' }, ['no-encryption-key']],
    // It has no such field.
    [{ type: 'database' }, []],
    [{ type: 'load-balancer', scheme: 'external' }, ['public']],
    [{ type: 'load-balancer', scheme: 'internal' }, []],
    [{ type: 'registry', visibility: 'public' }, ['public']],
    [rule({ action: 'allow' }), ['public']],
    [rule({ cidrBlocks: ['::/0'] }), ['public']],
    [rule({ action: 'deny' }), []],
    [rule({ direction: 'egress' }), []],
    [rule({ cidrBlocks: ['10.0.0.0/8'] }), []],
    [{ type: 'certificate', expiresAt: '2026-05-01' }, ['expired']],
    [{ type: 'certificate', expiresAt: '2026-06-20' }, ['expiring']],
    [{ type: 'certificate', expiresAt: '2027-06-20' }, []],
    [{ type: 'printer', publicAccess: true }, []],
  ])('%j: %j', (spec, risks) => {
    expect(risksOf(spec)).toEqual(risks);
  });

  it('flags what is not in the catalog', () => {
    expect(getRisks(undefined)).toEqual(['missing']);
  });
});
