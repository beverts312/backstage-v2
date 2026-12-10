import { getCertificateExpiry } from './certificateExpiry';

const now = new Date('2026-12-09T12:00:00.000Z');

describe('getCertificateExpiry', () => {
  it.each([
    ['2026-12-08', 'expired'],
    ['2026-12-09T11:59:59.000Z', 'expired'],
    ['2026-12-09T12:00:00.000Z', 'expiring'],
    ['2026-12-20', 'expiring'],
    ['2027-01-08T12:00:00.000Z', 'expiring'],
  ])('flags %s as %s', (expiresAt, expected) => {
    expect(getCertificateExpiry(expiresAt, now)).toBe(expected);
  });

  it.each(['2027-01-08T12:00:01.000Z', '2027-06-01'])(
    'does not flag %s',
    expiresAt => {
      expect(getCertificateExpiry(expiresAt, now)).toBeUndefined();
    },
  );

  it.each([undefined, null, '', 'soon', 42, {}])('ignores %p', expiresAt => {
    expect(getCertificateExpiry(expiresAt, now)).toBeUndefined();
  });
});
