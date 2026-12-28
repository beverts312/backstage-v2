import { useEffect } from 'react';

/** The question asked before leaving with changes that may be lost. */
export const LEAVE_MESSAGE =
  'You have changes that have not been saved. Leave this page anyway?';

/** Whether a click on `anchor` would take the user elsewhere in this tab. */
function leavesPage(event: MouseEvent, anchor: HTMLAnchorElement) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    anchor.hasAttribute('download') ||
    (anchor.target && anchor.target !== '_self')
  ) {
    return false;
  }
  const url = new URL(anchor.href, window.location.href);
  const here = window.location;
  return !(
    url.origin === here.origin &&
    url.pathname === here.pathname &&
    url.search === here.search
  );
}

/**
 * Warns before the user leaves the page while `warn` is set: when closing
 * or reloading the tab, and when following a link. The app's router has no
 * way to block other navigation, such as the browser's back button.
 */
export function useUnsavedChangesGuard(warn: boolean) {
  useEffect(() => {
    if (!warn) {
      return undefined;
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older browsers need returnValue set to show the prompt.
      event.returnValue = '';
    };
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.('a[href]');
      if (
        anchor instanceof HTMLAnchorElement &&
        leavesPage(event, anchor) &&
        // The router offers no way to hold a navigation while asking in the
        // page itself, so the browser's own prompt is used.
        // eslint-disable-next-line no-alert
        !window.confirm(LEAVE_MESSAGE)
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    // Capture, so the check runs before the router handles the click.
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [warn]);
}
