import { useApi } from '@backstage/frontend-plugin-api';
import { useLiveReload } from '@beverts312/backstage-plugin-live-reload-react';
import {
  RING_SIGNALS_CHANNEL,
  RingLinkInfo,
  RingSignal,
} from '@beverts312/backstage-plugin-ring-common';
import { useCallback, useEffect, useState } from 'react';
import { ringApiRef } from './api';

const isLink = ({ type }: RingSignal) => type === 'link';

/** Whether an account is linked, also when that changes. */
export function useRingLink() {
  const api = useApi(ringApiRef);
  const [state, setState] = useState<{ link?: RingLinkInfo; error?: Error }>(
    {},
  );
  const reload = useCallback(() => {
    api.getLink().then(
      link => setState({ link }),
      error => setState({ error }),
    );
  }, [api]);
  useEffect(reload, [reload]);
  useLiveReload({ channel: RING_SIGNALS_CHANNEL, concerns: isLink, reload });
  return { ...state, reload };
}
