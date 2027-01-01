import { ComponentType } from 'react';
import { Entity } from '@backstage/catalog-model';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  AsyncEntityProvider,
  catalogApiRef,
} from '@backstage/plugin-catalog-react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mediaApiRef } from '../api';
import { MediaMetadataCard } from './MediaMetadataCard';
import { MediaWorkflowsCard } from './MediaWorkflowsCard';

const asset = (spec: object = {}): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name: 'film', namespace: 'default', etag: 'old' },
  spec: {
    type: 'video',
    owner: 'group:default/studio',
    files: [
      {
        ...{ role: 'original', store: 'nas', path: 'a.mov' },
        ...{ mimeType: 'video/quicktime', codec: 'hevc' },
        ...{ width: 3840, height: 2160 },
      },
    ],
    ...spec,
  } as any,
});

const api = { getWorkflows: jest.fn(), startWorkflow: jest.fn() };
const catalog = { getEntityByRef: jest.fn() };
const refresh = jest.fn();

const render = (Card: ComponentType, entity = asset()) =>
  renderInTestApp(
    <TestApiProvider
      apis={[
        [mediaApiRef, api as any],
        [catalogApiRef, catalog as any],
      ]}
    >
      <AsyncEntityProvider entity={entity} loading={false} refresh={refresh}>
        <Card />
      </AsyncEntityProvider>
    </TestApiProvider>,
  );

beforeEach(() => jest.resetAllMocks());

const proxy = { id: 'proxy', title: 'Generate proxy', description: 'Smaller.' };
const startedAt = '2026-07-04T06:12:00Z';

describe('MediaWorkflowsCard', () => {
  it('runs a workflow, and shows the asset anew when it is done', async () => {
    api.getWorkflows.mockResolvedValue({ workflows: [proxy] });
    const running = { ...proxy, run: { state: 'waiting', startedAt } };
    api.startWorkflow.mockResolvedValue(running);
    catalog.getEntityByRef.mockResolvedValue({ metadata: { etag: 'new' } });
    await render(MediaWorkflowsCard);
    const button = await screen.findByRole('button', {
      name: 'Run Generate proxy',
    });
    expect(screen.getByText('Smaller.')).toBeInTheDocument();
    await userEvent.click(button);
    expect(api.startWorkflow).toHaveBeenCalledWith(
      { namespace: 'default', name: 'film' },
      'proxy',
    );
    expect(
      await screen.findByText('Waiting for a worker…'),
    ).toBeInTheDocument();
    expect(button).toBeDisabled();

    api.getWorkflows.mockResolvedValue({
      workflows: [
        { ...proxy, run: { state: 'done', startedAt, finishedAt: startedAt } },
      ],
    });
    await screen.findByText(/^Done /, {}, { timeout: 5000 });
    expect(button).toBeEnabled();
    expect(button).toHaveTextContent('Run again');
    await waitFor(() => expect(refresh).toHaveBeenCalled(), { timeout: 5000 });
  }, 15_000);

  it('says why a run failed, or could not start', async () => {
    api.getWorkflows.mockResolvedValue({
      workflows: [
        { ...proxy, run: { state: 'failed', startedAt, reason: 'No picture' } },
      ],
    });
    api.startWorkflow.mockRejectedValue(new Error('Not now'));
    await render(MediaWorkflowsCard);
    expect(
      await screen.findByText(/^Failed .*No picture$/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Generate proxy: Not now',
    );
  });

  it('cannot start any while Temporal is down', async () => {
    api.getWorkflows.mockResolvedValue({
      workflows: [proxy],
      isUnavailable: true,
    });
    await render(MediaWorkflowsCard);
    expect(
      await screen.findByText("Temporal can't be reached right now"),
    ).toBeInTheDocument();
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('shows nothing without workflows', async () => {
    api.getWorkflows.mockResolvedValue({ workflows: [] });
    await render(MediaWorkflowsCard);
    await waitFor(() => expect(api.getWorkflows).toHaveBeenCalled());
    expect(screen.queryByText('Workflows')).not.toBeInTheDocument();
  });
});

describe('MediaMetadataCard', () => {
  it('shows what is known, with a link to a map', async () => {
    await render(
      MediaMetadataCard,
      asset({
        metadata: {
          ...{ camera: 'Google Pixel', frameRate: 29.97, bitrate: 12_345_678 },
          ...{ audioCodec: 'aac', audioChannels: 2, sampleRate: 44_100 },
          ...{ resolution: '4k', orientation: 'landscape' },
          location: { latitude: 37.3349, longitude: -122.009, altitude: 10.5 },
        },
      }),
    );
    for (const text of [
      'Google Pixel',
      '3840×2160 (4k)',
      '29.97 fps',
      '12.3 Mbit/s',
      'aac · stereo · 44.1 kHz',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.queryByText('Lens')).not.toBeInTheDocument();
    expect(screen.queryByText('Set by hand')).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /37\.3349° N, 122\.009° W, 10\.5 m/ }),
    ).toHaveAttribute(
      'href',
      'https://www.openstreetmap.org/?mlat=37.3349&mlon=-122.009#map=15/37.3349/-122.009',
    );
  });

  it('shows a location that was set by hand, also without metadata', async () => {
    await render(
      MediaMetadataCard,
      asset({ location: { latitude: 0, longitude: -2 } }),
    );
    expect(screen.getByRole('link', { name: /0° N, 2° W/ })).toHaveAttribute(
      'href',
      expect.stringContaining('mlat=0&mlon=-2'),
    );
    expect(screen.getByText('Set by hand')).toBeInTheDocument();
  });

  it('shows the location that was set by hand instead of that of the file', async () => {
    await render(
      MediaMetadataCard,
      asset({
        location: { latitude: 1, longitude: 2 },
        metadata: { location: { latitude: 3, longitude: 4 } },
      }),
    );
    expect(screen.getByRole('link')).toHaveTextContent('1° N, 2° E');
  });

  it('shows nothing without metadata and a location', async () => {
    await render(MediaMetadataCard);
    expect(screen.queryByText('Metadata')).not.toBeInTheDocument();
  });

  it('has sections for what else is known', async () => {
    await render(
      MediaMetadataCard,
      asset({
        metadata: {
          exposure: { shutterSpeed: 0.004, aperture: 1.8, flash: false },
          color: { bitDepth: 10, hdr: 'HLG' },
          credits: { creator: 'Jane', keywords: ['beach', 'sea'] },
          timecode: '01:00:00:00',
        },
      }),
    );
    const section = (name: string) => screen.getByRole('region', { name });
    expect(section('Exposure')).toHaveTextContent(
      /1\/250 s.*f\/1\.8.*Did not fire/,
    );
    expect(section('Color')).toHaveTextContent(/HLG.*10 bit/);
    expect(section('Credits')).toHaveTextContent(/Jane.*beach, sea/);
    expect(screen.getByText('01:00:00:00')).toBeInTheDocument();
    expect(screen.queryByText('Tags')).not.toBeInTheDocument();
    expect(screen.queryByText('ISO')).not.toBeInTheDocument();
  });
});
