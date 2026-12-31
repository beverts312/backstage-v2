import { useEffect, useState } from 'react';

const isDark = () => document.body.dataset.themeMode === 'dark';

/** Whether the theme of the app is dark. */
export function useIsDark(): boolean {
  const [dark, setDark] = useState(isDark);
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(isDark()));
    observer.observe(document.body, { attributeFilter: ['data-theme-mode'] });
    setDark(isDark());
    return () => observer.disconnect();
  }, []);
  return dark;
}
