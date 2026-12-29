import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { BucketUsage } from '@beverts312/backstage-plugin-storage-common';
import { screen } from '@testing-library/react';
import { StorageApi, storageApiRef } from '../api';
import { UsageCard } from './UsageCard';

const entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name: 'files' },
  spec: { type: 'bucket', vendor: 'google', externalId: 'acme-files' },
};

async function render(getUsage: () => Promise<BucketUsage>) {
  const api = { getUsage: jest.fn(getUsage) };
  await renderInTestApp(
    <TestApiProvider apis={[[storageApiRef, api as Partial<StorageApi>]]}>
      <EntityProvider entity={entity}>
        <UsageCard />
      </EntityProvider>
    </TestApiProvider>,
  );
  return api;
}

const reportedAt = '2026-12-01T00:00:00.000Z';

describe('UsageCard', () => {
  it('shows the size and cost, by storage class', async () => {
    const { getUsage } = await render(async () => ({
      reportedAt,
      bytes: 3e9,
      classes: [
        { storageClass: 'STANDARD', bytes: 2e9, monthlyCost: 1.5 },
        { storageClass: 'GLACIER_IR', bytes: 1e9, monthlyCost: 0.004 },
      ],
      monthlyCost: 1.504,
    }));
    expect(await screen.findByText('3.0 GB')).toBeInTheDocument();
    expect(screen.getAllByText('$1.50')).toHaveLength(2);
    expect(screen.getByText('Glacier Instant Retrieval')).toBeInTheDocument();
    expect(screen.getByText('less than $0.01')).toBeInTheDocument();
    expect(getUsage).toHaveBeenCalledWith({
      namespace: 'default',
      name: 'files',
    });
  });

  it('shows the size also if the price is not known', async () => {
    await render(async () => ({
      reportedAt,
      bytes: 2e9,
      classes: [{ storageClass: 'STANDARD', bytes: 2e9 }],
    }));
    expect(await screen.findByText('Unknown')).toBeInTheDocument();
    expect(screen.getByText('No known price')).toBeInTheDocument();
    expect(screen.getAllByText('2.0 GB')).toHaveLength(2);
  });

  it('says when there is no size yet', async () => {
    await render(async () => ({ bytes: 0, classes: [] }));
    expect(await screen.findByText(/No size reported yet/)).toBeInTheDocument();
  });

  it('says what is wrong', async () => {
    await render(async () => {
      throw new Error('Backstage has no access');
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Backstage has no access',
    );
  });
});
