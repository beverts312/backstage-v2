import { estimateMonthlyCost, getListPrices } from './index';

const GIB = 1024 ** 3;
const TIB = 1024 * GIB;

describe('estimateMonthlyCost', () => {
  const standard = getListPrices('aws', 'us-east-1').STANDARD;

  it.each([
    [0, 0],
    [100 * GIB, 2.3],
    [50 * TIB, 51200 * 0.023],
    [60 * TIB, 51200 * 0.023 + 10240 * 0.022],
    [600 * TIB, 51200 * 0.023 + 460800 * 0.022 + 102400 * 0.021],
  ])('adds up the tiers for %d bytes', (bytes, cost) => {
    expect(estimateMonthlyCost(bytes, standard)).toBeCloseTo(cost, 6);
  });
});

describe('getListPrices', () => {
  it('has those of Google Cloud by location', () => {
    expect(getListPrices('google', 'us-central1').NEARLINE).toEqual([
      { price: 0.01 },
    ]);
    expect(getListPrices('google', 'us').NEARLINE).toEqual([{ price: 0.015 }]);
  });

  it('has none for other regions', () => {
    expect(getListPrices('aws', 'eu-west-1')).toEqual({});
  });
});
