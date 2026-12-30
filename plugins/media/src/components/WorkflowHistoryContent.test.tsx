import { Entity } from '@backstage/catalog-model';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  EntityProvider,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { mediaApiRef } from '../api';
import { WorkflowHistoryContent } from './WorkflowHistoryContent';

const beach: Entity = {
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name: 'beach', namespace: 'default', title: 'Beach' },
};
const run = {
  id: 'one',
  asset: 'mediaasset:default/beach',
  assetTitle: 'Beach',
  workflowTitle: 'Generate proxy',
  startedBy: 'user:default/jane',
  state: 'done',
  startedAt: '2026-07-04T06:12:00Z',
  finishedAt: '2026-07-04T06:13:33Z',
};
const getAssetWorkflowRuns = jest.fn();

const render = (result: AuthorizeResult = AuthorizeResult.ALLOW) =>
  renderInTestApp(
    <SWRConfig value={{ provider: () => new Map() }}>
      <TestApiProvider
        apis={[
          [mediaApiRef, { getAssetWorkflowRuns } as any],
          [permissionApiRef, { authorize: async () => ({ result } as any) }],
        ]}
      >
        <EntityProvider entity={beach}>
          <WorkflowHistoryContent />
        </EntityProvider>
      </TestApiProvider>
    </SWRConfig>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );
const rows = async () =>
  within(await screen.findByRole('grid', { name: 'Workflow runs' }))
    .getAllByRole('row')
    .map(row => row.textContent);

beforeEach(() => jest.resetAllMocks());

describe('WorkflowHistoryContent', () => {
  it('shows the runs of the asset, without a column for it', async () => {
    getAssetWorkflowRuns.mockResolvedValue({ runs: [run] });
    await render();
    expect(await rows()).toEqual([
      expect.stringMatching(/^Workflow.*Started by$/),
      expect.stringMatching(/^Generate proxyDone.*1:33.*jane$/),
    ]);
    expect(getAssetWorkflowRuns).toHaveBeenCalledWith(
      { namespace: 'default', name: 'beach' },
      50,
    );
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('looks again while one is running', async () => {
    getAssetWorkflowRuns.mockResolvedValueOnce({
      runs: [{ ...run, state: 'running', finishedAt: undefined }],
    });
    getAssetWorkflowRuns.mockResolvedValue({ runs: [run] });
    await render();
    expect(await screen.findByText('Running')).toBeInTheDocument();
    await screen.findByText('Done', {}, { timeout: 8000 });
  }, 15_000);

  it('shows older ones on request', async () => {
    getAssetWorkflowRuns.mockImplementation(async (_, limit) =>
      limit === 50
        ? { runs: [run], hasMore: true }
        : { runs: [run, { ...run, id: 'two' }] },
    );
    await render();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Show more' }),
    );
    await waitFor(async () => expect(await rows()).toHaveLength(3));
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it.each([
    [{ runs: [] }, /^No workflows have been run/],
    [{ runs: [run], isUnavailable: true }, /^Temporal can't be reached/],
  ])('says what there is for %j', async (list, text) => {
    getAssetWorkflowRuns.mockResolvedValue(list);
    await render();
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('is only for those who may edit the asset', async () => {
    await render(AuthorizeResult.DENY);
    expect(
      await screen.findByText(/^Only people who can edit this asset/),
    ).toBeInTheDocument();
    expect(getAssetWorkflowRuns).not.toHaveBeenCalled();
  });
});
