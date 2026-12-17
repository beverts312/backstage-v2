import {
  createPageRequestSchema,
  listPagesQuerySchema,
  putPageGrantsRequestSchema,
  savePageContentRequestSchema,
  updatePageRequestSchema,
} from './api';

const UUID = '2f0b8a5e-8a1c-4a9e-9c55-0a1b2c3d4e5f';

describe('createPageRequestSchema', () => {
  it('applies defaults and normalises refs', () => {
    expect(
      createPageRequestSchema.parse({
        title: '  Runbook  ',
        entityRef: 'component:my-service',
        ownerRef: 'group:team-a',
      }),
    ).toEqual({
      title: 'Runbook',
      entityRef: 'component:default/my-service',
      ownerRef: 'group:default/team-a',
      visibility: 'public',
    });
  });

  it('requires a non-empty title', () => {
    expect(createPageRequestSchema.safeParse({}).success).toBe(false);
    expect(createPageRequestSchema.safeParse({ title: '  ' }).success).toBe(
      false,
    );
  });

  it('validates content', () => {
    expect(
      createPageRequestSchema.safeParse({
        title: 'x',
        content: { type: 'doc', content: [{ type: 'iframe' }] },
      }).success,
    ).toBe(false);
  });
});

describe('updatePageRequestSchema', () => {
  it('requires at least one field', () => {
    expect(updatePageRequestSchema.safeParse({}).success).toBe(false);
  });

  it('allows moving a page to the top level', () => {
    expect(updatePageRequestSchema.parse({ parentId: null })).toEqual({
      parentId: null,
    });
  });
});

describe('savePageContentRequestSchema', () => {
  it('requires a base revision', () => {
    expect(
      savePageContentRequestSchema.safeParse({ content: { type: 'doc' } })
        .success,
    ).toBe(false);
    expect(
      savePageContentRequestSchema.safeParse({
        baseRevisionId: UUID,
        content: { type: 'doc' },
      }).success,
    ).toBe(true);
  });
});

describe('listPagesQuerySchema', () => {
  it('coerces and defaults the limit', () => {
    expect(listPagesQuerySchema.parse({})).toEqual({
      limit: 50,
      match: 'any',
      sort: 'title',
    });
    expect(listPagesQuerySchema.parse({ limit: '10' }).limit).toBe(10);
  });

  it.each([{ limit: '0' }, { limit: '101' }, { parentId: 'nope' }])(
    'rejects %j',
    query => {
      expect(listPagesQuerySchema.safeParse(query).success).toBe(false);
    },
  );

  it('splits and normalises the labels filter', () => {
    expect(
      listPagesQuerySchema.parse({ labels: 'News, ops,,' }).labels,
    ).toEqual(['news', 'ops']);
    expect(listPagesQuerySchema.parse({ match: 'all' }).match).toBe('all');
    expect(listPagesQuerySchema.safeParse({ sort: 'newest' }).success).toBe(
      false,
    );
  });

  it('accepts root as parent', () => {
    expect(listPagesQuerySchema.parse({ parentId: 'root' }).parentId).toBe(
      'root',
    );
  });
});

describe('labels', () => {
  it('lowercases and deduplicates labels on create and update', () => {
    expect(
      createPageRequestSchema.parse({
        title: 'A',
        labels: ['News', 'news', ' ops '],
      }).labels,
    ).toEqual(['news', 'ops']);
    expect(updatePageRequestSchema.parse({ labels: [] }).labels).toEqual([]);
  });

  it.each([['has space'], ['-lead'], ['x'.repeat(41)], ['']])(
    'rejects the label %j',
    label => {
      expect(
        createPageRequestSchema.safeParse({ title: 'A', labels: [label] })
          .success,
      ).toBe(false);
    },
  );

  it('rejects too many labels', () => {
    const labels = Array.from({ length: 21 }, (_, i) => `label-${i}`);
    expect(
      createPageRequestSchema.safeParse({ title: 'A', labels }).success,
    ).toBe(false);
  });
});

describe('putPageGrantsRequestSchema', () => {
  it('accepts unique grants', () => {
    expect(
      putPageGrantsRequestSchema.safeParse({
        grants: [
          { principalRef: 'user:a', role: 'viewer' },
          { principalRef: 'group:b', role: 'admin' },
        ],
      }).success,
    ).toBe(true);
  });

  it('rejects duplicate principals after normalisation', () => {
    expect(
      putPageGrantsRequestSchema.safeParse({
        grants: [
          { principalRef: 'user:a', role: 'viewer' },
          { principalRef: 'User:Default/A', role: 'editor' },
        ],
      }).success,
    ).toBe(false);
  });

  it('rejects unknown roles and non-principal refs', () => {
    expect(
      putPageGrantsRequestSchema.safeParse({
        grants: [{ principalRef: 'user:a', role: 'owner' }],
      }).success,
    ).toBe(false);
    expect(
      putPageGrantsRequestSchema.safeParse({
        grants: [{ principalRef: 'component:a', role: 'viewer' }],
      }).success,
    ).toBe(false);
  });
});
