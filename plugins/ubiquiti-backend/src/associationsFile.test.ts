import { parse } from 'yaml';
import { editAssociationsFile } from './associationsFile';

const HOME = { console: 'home', site: 'default' };
const SITE = 'site: resource:default/ubiquiti-site-home-default';
const TV = 'resource:default/tv';
const MAC = '00:00:5e:00:53:12';

const add = (content: string | undefined, clientMac?: string) =>
  editAssociationsFile(content, HOME, TV, { clientMac });
const remove = (content: string) =>
  editAssociationsFile(content, HOME, TV, undefined);

describe('editAssociationsFile', () => {
  it('makes the file', () => {
    expect(add(undefined)).toBe(`${SITE}\nentities:\n  - ref: ${TV}\n`);
    expect(add(undefined, MAC)).toBe(
      `${SITE}\nentities:\n  - ref: ${TV}\n    clientMac: '${MAC}'\n`,
    );
    expect(() => editAssociationsFile(undefined, HOME, TV, undefined)).toThrow(
      'There is no associations file',
    );
  });

  const nas = `  - ref: resource:default/nas   # in the closet`;
  it.each([
    ['indented', `# Home\n${SITE}\n\nentities:\n${nas}\n`, '  '],
    [
      'not indented, with something after it',
      `entities:\n- ref: "resource:default/nas"\n  clientMac: ${MAC.replace(
        '12',
        '99',
      )} # x\n`,
      '',
    ],
    ['with Windows line ends', `${SITE}\r\nentities:\r\n${nas}\r\n`, '  '],
  ])('adds, links and removes only its lines: %s', (_, start, indent) => {
    const eol = start.includes('\r\n') ? '\r\n' : '\n';
    const end = start.includes('site:') ? '' : `# The site\n${SITE}\n`;
    const content = start + end;
    const ref = `${indent}- ref: ${TV}${eol}`;
    const mac = (value: string) => `${indent}  clientMac: '${value}'${eol}`;

    const added = add(content);
    expect(added).toBe(start + ref + end);
    const linked = add(added, MAC);
    expect(linked).toBe(start + ref + mac(MAC) + end);
    const other = '00:00:5e:00:53:13';
    expect(add(linked, other)).toBe(start + ref + mac(other) + end);
    expect(remove(linked)).toBe(content);
  });

  it('can become empty, and be filled again', () => {
    const content = `# Home\n${SITE}\nentities: # all of them\n  - ref: ${TV}\n`;
    const empty = remove(content);
    expect(empty).toBe(`# Home\n${SITE}\nentities: [] # all of them\n`);
    expect(add(empty)).toBe(content);
  });

  it('adds a line end to a file without one', () => {
    const content = `${SITE}\nentities:\n  - ref: resource:default/nas`;
    expect(add(content)).toBe(`${content}\n  - ref: ${TV}\n`);
  });

  it('also changes unusual layouts', () => {
    const content = `# Home\n${SITE}\nentities: [{ ref: 'resource:nas' }]\n`;
    const added = add(content, MAC);
    expect(added).toContain('# Home');
    expect(parse(remove(added))).toEqual(parse(content));
    expect(add(add(content), MAC)).toBe(added);
  });

  it('leaves the file when there is nothing to change', () => {
    const content = `${SITE}\nentities:\n- {ref: 'Resource:tv'}\n`;
    expect(add(content)).toBe(content);
    expect(remove(`${SITE}\nentities: []\n`)).toBe(`${SITE}\nentities: []\n`);
  });

  it('refuses a file that is not valid', () => {
    expect(() => add('site: resource:default/other\nentities: []')).toThrow(
      'must be resource:default/ubiquiti-site-home-default',
    );
  });
});
