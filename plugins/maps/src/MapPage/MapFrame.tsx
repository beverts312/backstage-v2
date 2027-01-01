import { useApi } from '@backstage/frontend-plugin-api';
import { Skeleton } from '@backstage/ui';
import { useEffect, useRef, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { mapsApiRef } from '../api';
import { MarkerGroup, MediaGroup } from './markers';
import { useIsDark } from './useIsDark';

/** After this, Google isn't expected to answer any more. */
const TIMEOUT_MS = 20_000;

/**
 * Google's map, in a frame that can't reach the app. It only gets positions and their labels, and
 * neither names nor what is there.
 */
export function MapFrame(props: {
  groups: MarkerGroup[];
  /** Those close together share a marker. Keep the same array while nothing changes. */
  media?: MediaGroup[];
  selected?: string;
  /** IDs of media groups. The map moves to the first. Keep the same array, too. */
  selectedMedia?: string[];
  /** Changes when the map should move to what is selected. */
  zoomTo?: number;
  onSelect: (id: string) => void;
  /** Gets the IDs of all media groups in the marker. */
  onSelectMedia?: (ids: string[]) => void;
  /** Google refused the key, or can't be reached. */
  onFailed: () => void;
}) {
  const { groups, selected, zoomTo, onSelect, onFailed } = props;
  const { media, selectedMedia, onSelectMedia } = props;
  const mapsApi = useApi(mapsApiRef);
  const { value: url } = useAsync(() => mapsApi.getFrameUrl(), [mapsApi]);
  const dark = useIsDark();
  const ref = useRef<HTMLIFrameElement>(null);
  const [isListening, setIsListening] = useState(false);
  const [isDrawn, setIsDrawn] = useState(false);

  const now = { groups, media, onSelect, onSelectMedia, onFailed };
  const latest = useRef(now);
  latest.current = now;
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!ref.current || event.source !== ref.current.contentWindow) {
        return;
      }
      const { type, id, ids } = event.data ?? {};
      if (type === 'listening') {
        setIsListening(true);
      } else if (type === 'drawn') {
        setIsDrawn(true);
      } else if (type === 'failed') {
        latest.current.onFailed();
      } else if (
        type === 'select' &&
        latest.current.groups.some(group => group.id === id)
      ) {
        latest.current.onSelect(id);
      } else if (type === 'selectMedia' && Array.isArray(ids)) {
        const chosen = new Set(ids);
        const known = (latest.current.media ?? [])
          .map(group => group.id)
          .filter(each => chosen.has(each));
        if (known.length) {
          latest.current.onSelectMedia?.(known);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (isDrawn) {
      return undefined;
    }
    const timeout = setTimeout(() => latest.current.onFailed(), TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [isDrawn]);

  useEffect(() => {
    if (isListening) {
      ref.current?.contentWindow?.postMessage(
        {
          type: 'show',
          dark,
          selected,
          selectedMedia,
          zoomTo,
          media: media?.map(({ id, latitude, longitude, assets }) => ({
            ...{ id, latitude, longitude },
            count: assets.length,
          })),
          markers: groups.map(({ id, label, position, locations }) => ({
            ...position,
            id,
            count: locations.length,
            label:
              locations.length > 1 ? `${label} (${locations.length})` : label,
          })),
        },
        // The sandbox gives the frame an origin that can't be named.
        '*',
      );
    }
  }, [isListening, groups, media, selected, selectedMedia, zoomTo, dark]);

  return (
    <div style={{ position: 'relative', height: '100%' }}>
      {url && (
        <iframe
          ref={ref}
          title="Map"
          src={url}
          // Not `allow-same-origin`, which would let Google's script act as the user.
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          style={{ display: 'block', width: '100%', height: '100%', border: 0 }}
        />
      )}
      {!isDrawn && (
        <Skeleton
          role="status"
          aria-label="Loading the map"
          style={{ position: 'absolute', inset: 0 }}
        />
      )}
    </div>
  );
}
