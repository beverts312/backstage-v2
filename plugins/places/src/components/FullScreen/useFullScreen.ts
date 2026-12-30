import { createContext, useContext } from 'react';

/** Whether what is inside a `FullScreenArea` fills the screen. */
export const FullScreenContext = createContext<{
  isOn: boolean;
  /** Not there outside of an area, where nothing can fill the screen. */
  toggle?: () => void;
}>({ isOn: false });

export const useFullScreen = () => useContext(FullScreenContext);
