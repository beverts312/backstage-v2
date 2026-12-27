import { parseAllDocuments } from 'yaml';
import { setEntityAnnotations } from './annotations';

const tv = { kind: 'Resource', namespace: 'default', name: 'tv' };
const SITE = 'ubiquiti.beverts312.io/site';
const MAC = 'ubiquiti.beverts312.io/client-mac';
const site = 'resource:default/ubiquiti-site-home-default';

const withAnnotations = `# The TV in the living room
apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name:   tv   # do not rename
  annotations:
    # where the manual is
    example.com/manual: "https://example.com/tv"   # English

  tags: [ living-room,  "4k" ]
spec:
    type: 'device'
    owner: group:default/home
`;

const plain = `kind: Resource
metadata:
  name: tv
spec:
  type: device
`;

describe('setEntityAnnotations', () => {
  it('adds only its own line, and keeps comments and formatting', () => {
    expect(setEntityAnnotations(withAnnotations, tv, { [SITE]: site })).toBe(
      withAnnotations.replace(
        '# English\n',
        `# English\n    ${SITE}: ${site}\n`,
      ),
    );
  });

  it('adds annotations to an entity that has none', () => {
    expect(setEntityAnnotations(plain, tv, { [SITE]: site })).toBe(
      `kind: Resource
metadata:
  name: tv
  annotations:
    ${SITE}: ${site}
spec:
  type: device
`,
    );
  });

  it.each([
    ['a list at the end of metadata', '  tags:\n    - a\n    - b\n'],
    ['a list that is not indented', '  tags:\n  - a\n  - b\n'],
    ['links', '  links:\n    - url: https://x\n      title: X\n'],
    ['a long text', '  description: |\n    One\n\n    Two\n'],
    ['a folded text', '  description: >-\n    One\n    Two\n'],
  ])('adds annotations after %s', (_, end) => {
    const text = plain.replace('  name: tv\n', `  name: tv\n${end}`);
    expect(setEntityAnnotations(text, tv, { [SITE]: site })).toBe(
      text.replace(end, `${end}  annotations:\n    ${SITE}: ${site}\n`),
    );
  });

  it.each([['annotations: {}'], ['annotations:'], ['annotations: # none yet']])(
    'fills in `%s`',
    empty => {
      const text = plain.replace('name: tv\n', `name: tv\n  ${empty}\n`);
      expect(setEntityAnnotations(text, tv, { [SITE]: site })).toBe(
        text.replace(
          `${empty}\n`,
          `${empty.replace(' {}', '')}\n    ${SITE}: ${site}\n`,
        ),
      );
    },
  );

  it('changes a value in place', () => {
    const next = setEntityAnnotations(withAnnotations, tv, {
      'example.com/manual': 'https://example.com/new',
    });
    expect(next).toBe(
      withAnnotations.replace(
        '"https://example.com/tv"',
        'https://example.com/new',
      ),
    );
  });

  it('changes only the right entity in a file with several', () => {
    const other = plain.replace('name: tv', 'name: radio');
    const text = `${other}---\n${plain}---\n# last\n${plain.replace(
      'name: tv',
      'name: tv\n  namespace: attic',
    )}`;
    expect(setEntityAnnotations(text, tv, { [SITE]: site })).toBe(
      text.replace(
        '  name: tv\nspec',
        `  name: tv\n  annotations:\n    ${SITE}: ${site}\nspec`,
      ),
    );
    expect(
      setEntityAnnotations(
        text,
        { ...tv, namespace: 'attic' },
        { [SITE]: site },
      ),
    ).toBe(
      text.replace(
        '  namespace: attic\n',
        `  namespace: attic\n  annotations:\n    ${SITE}: ${site}\n`,
      ),
    );
  });

  it('gives back the original when what it added is removed', () => {
    for (const text of [withAnnotations, plain]) {
      const added = setEntityAnnotations(text, tv, {
        [SITE]: site,
        [MAC]: '00:00:5e:00:53:01',
      });
      expect(added).not.toBe(text);
      expect(
        setEntityAnnotations(added, tv, { [SITE]: null, [MAC]: null }),
      ).toBe(text);
    }
  });

  it('changes nothing when there is nothing to change', () => {
    expect(
      setEntityAnnotations(withAnnotations, tv, {
        'example.com/manual': 'https://example.com/tv',
        [SITE]: null,
      }),
    ).toBe(withAnnotations);
  });

  it('quotes values that some YAML readers would not see as text', () => {
    // Read as a base 60 number by YAML 1.1.
    const mac = '00:11:22:33:44:55';
    expect(setEntityAnnotations(plain, tv, { [MAC]: mac })).toContain(
      `${MAC}: "${mac}"\n`,
    );
    for (const value of ['true', '12', '', 'a: b', '# x', 'two\nlines', '*x']) {
      const text = setEntityAnnotations(withAnnotations, tv, { [MAC]: value });
      const [doc] = parseAllDocuments(text) as any[];
      expect(doc.toJS().metadata.annotations[MAC]).toBe(value);
    }
  });

  it('keeps Windows line endings, and copes with no newline at the end', () => {
    const windows = plain.replace(/\n/g, '\r\n');
    expect(setEntityAnnotations(windows, tv, { [SITE]: site })).toBe(
      setEntityAnnotations(plain, tv, { [SITE]: site }).replace(/\n/g, '\r\n'),
    );
    const open = 'kind: Resource\nmetadata:\n  name: tv';
    expect(setEntityAnnotations(open, tv, { [SITE]: site })).toBe(
      `${open}\n  annotations:\n    ${SITE}: ${site}\n`,
    );
  });

  it('copes with other layouts, and keeps the other documents', () => {
    const text = `# first\n${plain}---\n# second\nkind: Resource\nmetadata: { name: radio, annotations: { a: b } }\n`;
    const radio = { ...tv, name: 'radio' };
    const next = setEntityAnnotations(text, radio, { [SITE]: site });
    const docs = parseAllDocuments(next) as any[];
    expect(docs.map(doc => doc.toJS().metadata)).toEqual([
      { name: 'tv' },
      { name: 'radio', annotations: { a: 'b', [SITE]: site } },
    ]);
    expect(next).toContain('# first');
    expect(next).toContain('# second');
  });

  it('refuses a file without the entity, or that is not YAML', () => {
    expect(() =>
      setEntityAnnotations(plain, { ...tv, name: 'radio' }, { a: 'b' }),
    ).toThrow(/no entity resource:default\/radio/);
    expect(() => setEntityAnnotations('', tv, { a: 'b' })).toThrow(/no entity/);
    expect(() => setEntityAnnotations('a: [', tv, { a: 'b' })).toThrow(
      /Not valid YAML/,
    );
    expect(() =>
      setEntityAnnotations(`${plain}---\n${plain}`, tv, { a: 'b' }),
    ).toThrow(/more than one/);
  });
});
