import { useEffect, useState } from 'react';
import { fillHeightFor } from './layout';

/** The height with which a plan of this width fills the window, as that is resized. */
export function useFillHeight(width: number): number {
  const [windowHeight, setWindowHeight] = useState(() => window.innerHeight);
  useEffect(() => {
    const update = () => setWindowHeight(window.innerHeight);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return fillHeightFor(width, windowHeight);
}
