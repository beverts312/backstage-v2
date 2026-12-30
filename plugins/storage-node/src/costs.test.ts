import { ConfigReader } from '@backstage/config';
import { createStorageCostEstimator } from './costs';

const GIB = 1024 ** 3;

describe('createStorageCostEstimator', () => {
  const estimate = createStorageCostEstimator({
    config: new ConfigReader({
      storage: {
        aws: { region: 'us-west-2' },
        prices: [
          {
            vendor: 'google',
            region: 'eu',
            usdPerGiBMonth: { STANDARD: 0.5 },
          },
        ],
      },
    }),
  });

  it.each([
    [{ vendor: 'aws', region: 'us-east-1' }, 2.3],
    [{ vendor: 'aws' }, 2.3],
    [{ vendor: 'aws', region: 'us-east-1', storageClass: 'GLACIER_IR' }, 0.4],
    [{ vendor: 'google', region: 'US' }, 2.6],
    [{ vendor: 'google', region: 'us', storageClass: 'multi_regional' }, 2.6],
    [{ vendor: 'google', region: 'eu' }, 50],
    [{ vendor: 'google' }, undefined],
    [{ vendor: 'aws', region: 'eu-west-1' }, undefined],
    [{ vendor: 'aws', region: 'us-east-1', storageClass: 'NEW' }, undefined],
  ] as const)('estimates %j', (stored, cost) => {
    const result = estimate({ ...stored, bytes: 100 * GIB });
    expect(result && Number(result.toFixed(6))).toBe(cost);
  });
});
