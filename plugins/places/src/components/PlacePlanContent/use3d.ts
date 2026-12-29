import { useCallback, useState } from 'react';
import { hasWebGL } from '../Plan3D/webgl';
import { useUrlState } from './useUrlState';

export type ViewMode = '3d' | '2d';

const STORAGE_KEY = 'places.view';

function readStored(): string | undefined {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

function store(mode: ViewMode) {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // It is then the default again next time.
  }
}

/** Whether to show 3D where there is the data for it, and why not. */
export interface ViewChoice {
  mode: ViewMode;
  /** `unsupported` by the browser, or it `failed` and can be tried again. */
  problem?: 'unsupported' | 'failed';
  choose: (mode: ViewMode) => void;
  onFail: () => void;
}

/**
 * The view in the URL, or else the last one chosen in this browser, or else 3D.
 *
 * @param isPossible - Whether there is anything to show in 3D.
 */
export function use3d(isPossible: boolean): ViewChoice {
  const url = useUrlState();
  const [hasFailed, setHasFailed] = useState(false);
  const [stored, setStored] = useState(readStored);
  const inUrl = url.get('view');
  const wanted = [
    inUrl,
    // Layers only show in 2D for now.
    url.get('layer') && '2d',
    stored,
  ].find(mode => mode === '3d' || mode === '2d');
  const onFail = useCallback(() => setHasFailed(true), []);

  let problem: ViewChoice['problem'];
  if (isPossible && !hasWebGL()) {
    problem = 'unsupported';
  } else if (hasFailed) {
    problem = 'failed';
  }
  return {
    mode: problem ? '2d' : (wanted as ViewMode | undefined) ?? '3d',
    problem,
    choose: mode => {
      setHasFailed(false);
      store(mode);
      setStored(mode);
      url.replace({ view: mode });
    },
    onFail,
  };
}
