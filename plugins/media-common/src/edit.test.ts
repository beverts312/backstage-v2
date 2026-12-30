import {
  getMediaAssetAdmins,
  parseMediaAssetChange,
  parseMediaImportFields,
} from './edit';

describe('parseMediaAssetChange', () => {
  it('cleans up texts, tags and refs', () => {
    expect(
      parseMediaAssetChange(
        {
          details: {
            title: ' Beach ',
            description: '  ',
            tags: [' drone', 'drone', 'c++'],
            system: 'Summer',
          },
          relatedTo: ['Place:House', 'user:contacts/jane'],
          sharing: { owner: 'Studio', access: { admins: ['user:jane'] } },
        },
        'films',
      ),
    ).toEqual({
      success: true,
      data: {
        details: {
          title: 'Beach',
          description: undefined,
          tags: ['drone', 'c++'],
          system: 'system:films/summer',
        },
        relatedTo: ['place:films/house', 'user:contacts/jane'],
        sharing: {
          owner: 'group:films/studio',
          access: { admins: ['user:films/jane'] },
        },
      },
    });
  });

  it.each([
    [{ details: { tags: ['No Way'] } }, 'details.tags.0'],
    [{ details: {} }, 'details.tags'],
    [{ details: { tags: [], title: 'x'.repeat(501) } }, 'details.title'],
    [{ details: { tags: [], system: 'group:x' } }, 'details.system'],
    [{ sharing: {} }, 'sharing.owner'],
    [{ sharing: { owner: 'x', access: {} } }, 'sharing.access'],
    [
      { sharing: { owner: 'x', access: { readers: [] } } },
      'sharing.access.readers',
    ],
    [
      { sharing: { owner: 'x', access: { admins: ['jane'] } } },
      'sharing.access.admins.0',
    ],
    [{ relatedTo: ['house'] }, 'relatedTo.0'],
    [{ relatedTo: 'place:house' }, 'relatedTo'],
    [{ files: [] }, ''],
    [undefined, ''],
  ])('refuses %j', (input, path) => {
    expect(parseMediaAssetChange(input)).toEqual({
      success: false,
      problems: [{ path, message: expect.any(String) }],
    });
  });
});

it('counts the owner as an admin, once', () => {
  const owner = 'user:default/jane';
  expect(getMediaAssetAdmins({ owner })).toEqual([owner]);
  expect(
    getMediaAssetAdmins({
      owner,
      access: { admins: [owner, 'group:default/studio'], editors: ['x'] },
    }),
  ).toEqual([owner, 'group:default/studio']);
});

describe('parseMediaImportFields', () => {
  it('checks when it was made, which a change to an asset cannot have', () => {
    const input = { capturedAt: '2026-07-04', relatedTo: ['Place:House'] };
    expect(parseMediaImportFields(input)).toEqual({
      success: true,
      data: { capturedAt: '2026-07-04', relatedTo: ['place:default/house'] },
    });
    expect(parseMediaImportFields({ capturedAt: '4 July' })).toMatchObject({
      problems: [{ path: 'capturedAt' }],
    });
    expect(parseMediaAssetChange(input).success).toBe(false);
  });
});
