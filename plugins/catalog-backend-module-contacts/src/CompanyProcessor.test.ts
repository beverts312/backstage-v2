import { CompanyProcessor } from './CompanyProcessor';

const company = (spec?: object) =>
  ({
    apiVersion: 'people.beverts312.io/v1alpha1',
    kind: 'Company',
    metadata: { name: 'example' },
    spec,
  } as any);

describe('CompanyProcessor', () => {
  const processor = new CompanyProcessor();

  it('accepts companies, and no other kinds', async () => {
    const check = (entity: any) => processor.validateEntityKind(entity);
    await expect(check(company())).resolves.toBe(true);
    await expect(check(company({ type: 'customer' }))).resolves.toBe(true);
    await expect(check({ ...company(), kind: 'Group' })).resolves.toBe(false);
  });

  it('says what is wrong', async () => {
    await expect(
      processor.validateEntityKind(company({ type: 1 })),
    ).rejects.toThrow('Invalid company: spec.type: Must be text');
    await expect(
      processor.validateEntityKind(company({ people: ['jane'] })),
    ).rejects.toThrow(/Invalid company: spec: .*people/);
  });
});
