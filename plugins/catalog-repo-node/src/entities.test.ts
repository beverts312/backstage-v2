import {
  entityToYaml,
  getEntityFromYaml,
  removeEntityFromYaml,
  updateEntityInYaml,
} from './entities';

const jane = { kind: 'User', namespace: 'contacts', name: 'jane' };
const JANE = `# Met at a conference.
apiVersion: backstage.io/v1alpha1
kind: User
metadata:
  namespace: contacts
  name: jane # not her nickname
  annotations:
    example.com/id: "007"
spec:
  memberOf: []

  # From her card.
  details:
    title: 'Engineer'
    location: Springfield # moved in 2020
    phones:
      # Prefers this one.
      - label: mobile
        number: '+13035550123'
      - number: 555-0199
  unknown: { a: 1 }
`;
const SAM = `---
kind: User
metadata: { name: sam, namespace: contacts }
spec:
    memberOf: [] # none
`;

const update = (content: string, edit: (entity: any) => void) => {
  const entity = getEntityFromYaml(content, jane)!;
  edit(entity);
  const text = updateEntityInYaml(content, jane, entity);
  expect(getEntityFromYaml(text, jane)).toEqual(
    JSON.parse(JSON.stringify(entity)),
  );
  return text;
};

describe('updateEntityInYaml', () => {
  it('gives back the same text if nothing is different', () => {
    expect(update(JANE, () => {})).toBe(JANE);
  });

  it('changes only the lines of what is different', () => {
    const text = update(JANE, ({ spec }) => {
      spec.details.title = 'Staff Engineer';
      spec.details.location = 'Shelbyville';
      spec.details.phones[1].number = '555-0100';
      spec.details.birthday = '1990-06-14';
    });
    expect(text.replace(/ +birthday: .*\n/, '')).toBe(
      JANE.replace("'Engineer'", "'Staff Engineer'")
        .replace('Springfield', 'Shelbyville')
        .replace('555-0199', '555-0100'),
    );
    // Quoted, as YAML 1.1 has dates.
    expect(text).toMatch(/birthday: (["'])1990-06-14\1/);
  });

  it('keeps the comments of list items when others are added and removed', () => {
    const text = update(JANE, ({ spec }) => {
      spec.details.phones = [
        { label: 'work', number: '+13035550124' },
        spec.details.phones[0],
      ];
    });
    expect(text).toMatch(/# Prefers this one\.\n +- label: mobile/);
    expect(text).not.toContain('555-0199');
  });

  it('removes fields, and fills lists that were empty', () => {
    const text = update(JANE, ({ spec }) => {
      delete spec.details;
      spec.memberOf = ['a'];
    });
    expect(text).not.toContain('details');
    expect(text).toContain('memberOf:\n    - a\n');
    expect(text).toContain('# Met at a conference.');
  });

  it('leaves other entities in the file, and the style of lists', () => {
    const content = `${JANE.replace(/^ {6}/gm, '    ')}${SAM}`;
    const text = update(content, ({ spec }) => {
      spec.details.title = 'Boss';
    });
    expect(text).toContain('    - label: mobile\n      number:');
    expect(text).toContain('memberOf: [] # none');
    expect(
      getEntityFromYaml(text, { ...jane, name: 'sam' })?.metadata.name,
    ).toBe('sam');
  });

  it('leaves a y that is there, and quotes a new one', () => {
    const text = update(JANE.replace('{ a: 1 }', '{ x: 1, y: 2 }'), entity => {
      entity.spec.more = { y: 'no' };
    });
    expect(text).toContain('  unknown: { x: 1, y: 2 }\n');
    expect(text).toContain('  more:\n    "y": "no"\n');
  });

  it('keeps Windows line endings', () => {
    const text = update(JANE.replace(/\n/g, '\r\n'), ({ spec }) => {
      spec.details.title = 'Boss';
    });
    expect(text.replace(/\r\n/g, '')).not.toContain('\n');
  });

  it('refuses what it can not change, and what is not there', () => {
    const aliased = JANE.replace("'Engineer'", '&t Engineer').replace(
      'unknown: { a: 1 }',
      'unknown: *t',
    );
    expect(() =>
      update(aliased, ({ spec }) => {
        delete spec.details.title;
      }),
    ).toThrow('can only be changed by hand');
    expect(() => updateEntityInYaml(SAM, jane, {})).toThrow('has no entity');
    expect(() => updateEntityInYaml(`${JANE}---\n${JANE}`, jane, {})).toThrow(
      'more than one',
    );
  });

  it('does not repeat what is in a broken file', () => {
    expect(() => getEntityFromYaml('secret: "x\n', jane)).toThrow(
      /^Not valid YAML: [A-Z_]+$/,
    );
  });
});

describe('removeEntityFromYaml', () => {
  it('gives null if nothing is left', () => {
    expect(removeEntityFromYaml(JANE, jane)).toBeNull();
  });

  it('leaves the others', () => {
    const text = removeEntityFromYaml(JANE + SAM, jane)!;
    expect(getEntityFromYaml(text, jane)).toBeUndefined();
    expect(text).toContain('memberOf: [] # none');
  });
});

describe('entityToYaml', () => {
  it('quotes what could be read as something else', () => {
    const entity = { a: '06-14', b: '1990-06-14', c: '+13035550123', d: 'no' };
    const text = entityToYaml(entity);
    expect(text).toMatch(/b: "1990-06-14"\nc: "\+13035550123"\nd: "no"\n$/);
  });
});

describe('without a ref', () => {
  const unnamed = 'kind: MediaAsset\n# Kept.\nspec: { type: video }\n';

  it('reads and changes the only entity, which needs no name', () => {
    const entity = getEntityFromYaml(unnamed)!;
    expect(entity).toEqual({ kind: 'MediaAsset', spec: { type: 'video' } });
    expect(
      updateEntityInYaml(unnamed, undefined, {
        ...entity,
        metadata: { title: 'Clip' },
      }),
    ).toBe(
      'kind: MediaAsset\n# Kept.\nspec: { type: video }\nmetadata:\n  title: Clip\n',
    );
  });

  it.each(['', `${unnamed}---\n${unnamed}`])('refuses %j', text => {
    expect(() => getEntityFromYaml(text)).toThrow(/exactly one entity/);
  });
});
