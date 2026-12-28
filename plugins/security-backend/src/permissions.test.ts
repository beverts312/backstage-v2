import { isEntityOwner } from './permissions';

describe('isEntityOwner', () => {
  const entity = {
    entityRef: 'component:default/payments-api',
    ownerRefs: ['group:default/sre'],
  };

  it('matches any of the claims, in any case', () => {
    const claims = ['user:default/alice', 'Group:default/SRE'];
    expect(isEntityOwner.apply(entity, { claims })).toBe(true);
    expect(isEntityOwner.toQuery({ claims })).toEqual({
      rule: 'entityOwner',
      claims: ['user:default/alice', 'group:default/sre'],
    });
  });

  it('matches nobody else, and no one for an entity without owners', () => {
    const claims = ['user:default/bob'];
    expect(isEntityOwner.apply(entity, { claims })).toBe(false);
    expect(isEntityOwner.apply(entity, { claims: [] })).toBe(false);
    expect(isEntityOwner.apply({ ...entity, ownerRefs: [] }, { claims })).toBe(
      false,
    );
  });
});
