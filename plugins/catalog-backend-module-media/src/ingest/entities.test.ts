import { parseSidecar, toEntityName } from './entities';

describe('toEntityName', () => {
  it.each([
    ['Beach at dawn!', 'beach-at-dawn'],
    ['Café_01', 'cafe-01'],
    [`${'a'.repeat(62)} b`, 'a'.repeat(62)],
  ])('%s', (title, name) => expect(toEntityName(title)).toBe(name));

  it('gives titles in another script a name too, each its own', () => {
    expect(toEntityName('海')).toMatch(/^asset-[0-9a-f]{10}$/);
    expect(toEntityName('海')).not.toBe(toEntityName('山'));
  });
});

describe('parseSidecar', () => {
  const head = 'apiVersion: media.beverts312.io/v1alpha1\nkind: MediaAsset\n';
  it.each([
    ['', 'exactly one entity'],
    [`${head}---\n${head}`, 'exactly one entity'],
    ['kind: User', 'must have kind: MediaAsset'],
    ['a: [', 'Flow sequence'],
    [`${head}spec: text`, 'Its spec must have fields'],
  ])('refuses %j', (text, message) => {
    expect(() => parseSidecar(Buffer.from(text))).toThrow(message);
  });
});
