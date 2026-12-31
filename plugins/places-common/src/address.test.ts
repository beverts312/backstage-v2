import { addressLines } from './address';

describe('addressLines', () => {
  it('are as on an envelope', () => {
    expect(
      addressLines({
        street: '1 Example Street',
        city: 'Springfield',
        region: 'IL',
        postalCode: '00000',
        country: 'US',
      }),
    ).toEqual(['1 Example Street', 'Springfield, IL 00000', 'US']);
  });

  it('leave out what is missing', () => {
    expect(addressLines({ region: 'CO', country: 'US' })).toEqual(['CO', 'US']);
    expect(addressLines({ city: 'Denver' })).toEqual(['Denver']);
    expect(addressLines({})).toEqual([]);
  });
});
