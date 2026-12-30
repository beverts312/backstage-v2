import { Sealer } from './seal';

describe('Sealer', () => {
  const sealer = new Sealer('a'.repeat(32));

  it('opens what it sealed', () => {
    const sealed = sealer.seal('tökens');
    expect(sealed).not.toContain('tökens');
    expect(sealer.seal('tökens')).not.toBe(sealed);
    expect(sealer.open(sealed)).toBe('tökens');
  });

  it('does not open anything else', () => {
    const sealed = sealer.seal('tokens');
    const bytes = Buffer.from(sealed.slice(3), 'base64');
    bytes[bytes.length - 1] ^= 1;
    expect(sealer.open(`v1.${bytes.toString('base64')}`)).toBeUndefined();
    expect(new Sealer('b'.repeat(32)).open(sealed)).toBeUndefined();
    expect(sealer.open(sealed.replace('v1', 'v2'))).toBeUndefined();
    expect(sealer.open('v1.AAAA')).toBeUndefined();
    expect(sealer.open('')).toBeUndefined();
  });
});
