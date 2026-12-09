import {
  entityRefSchema,
  isRoleAtLeast,
  principalRefSchema,
  slugSchema,
  slugify,
} from './types';

describe('entityRefSchema', () => {
  it('normalises references', () => {
    expect(entityRefSchema.parse('Component:Default/My-Service')).toBe(
      'component:default/my-service',
    );
    expect(entityRefSchema.parse('component:my-service')).toBe(
      'component:default/my-service',
    );
  });

  it.each(['', 'my-service', 'component:', ':default/x'])('rejects %j', ref => {
    expect(entityRefSchema.safeParse(ref).success).toBe(false);
  });
});

describe('principalRefSchema', () => {
  it('accepts users and groups', () => {
    expect(principalRefSchema.parse('user:jdoe')).toBe('user:default/jdoe');
    expect(principalRefSchema.parse('Group:Default/Team-A')).toBe(
      'group:default/team-a',
    );
  });

  it('rejects other kinds', () => {
    expect(principalRefSchema.safeParse('component:default/x').success).toBe(
      false,
    );
  });
});

describe('slugSchema', () => {
  it.each(['a', 'getting-started', 'v2-api-docs'])('accepts %j', slug => {
    expect(slugSchema.safeParse(slug).success).toBe(true);
  });

  it.each([
    '',
    'Has-Caps',
    '-leading',
    'trailing-',
    'double--hyphen',
    'with space',
    'a'.repeat(101),
  ])('rejects %j', slug => {
    expect(slugSchema.safeParse(slug).success).toBe(false);
  });
});

describe('slugify', () => {
  it.each([
    ['Getting Started', 'getting-started'],
    ['  API v2: Overview!  ', 'api-v2-overview'],
    ['Café Déjà Vu', 'cafe-deja-vu'],
    ['!!!', 'page'],
  ])('turns %j into %j', (title, slug) => {
    expect(slugify(title)).toBe(slug);
  });

  it('produces valid slugs for long titles', () => {
    const slug = slugify(`${'word '.repeat(50)}end`);
    expect(slugSchema.safeParse(slug).success).toBe(true);
  });
});

describe('isRoleAtLeast', () => {
  it('orders roles viewer < editor < admin', () => {
    expect(isRoleAtLeast('admin', 'editor')).toBe(true);
    expect(isRoleAtLeast('editor', 'editor')).toBe(true);
    expect(isRoleAtLeast('viewer', 'editor')).toBe(false);
  });
});
