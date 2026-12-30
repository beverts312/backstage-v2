import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { FullScreenContext } from './useFullScreen';

/** Hides everything beside an element, up to the body, and returns how to undo it. */
function hideOthers(element: HTMLElement) {
  const hidden: { style: CSSStyleDeclaration; before: string }[] = [];
  // What is directly in the body stays, as dialogs, menus and toasts are there.
  for (
    let current = element;
    current.parentElement && current.parentElement !== document.body;
    current = current.parentElement
  ) {
    for (const sibling of current.parentElement.children) {
      if (sibling !== current && sibling instanceof HTMLElement) {
        const { style } = sibling;
        hidden.push({ style, before: style.visibility });
        style.visibility = 'hidden';
      }
    }
  }
  return () =>
    hidden.forEach(({ style, before }) => {
      style.visibility = before;
    });
}

/**
 * Makes the browser full screen, where it can. It is the whole page and not one
 * element, as dialogs and menus are elsewhere on the page and wouldn't show.
 */
function enterFullScreen(onLeft: () => void) {
  const page = document.documentElement;
  let isDone = false;
  const exit = () => {
    if (document.fullscreenElement === page) {
      document.exitFullscreen().catch(() => {});
    }
  };
  const onChange = () => {
    if (!document.fullscreenElement) {
      onLeft();
    }
  };
  document.addEventListener('fullscreenchange', onChange);
  // Without it, such as on an iPhone, the area still fills the window.
  page.requestFullscreen?.().then(
    () => isDone && exit(),
    () => {},
  );
  return () => {
    isDone = true;
    document.removeEventListener('fullscreenchange', onChange);
    exit();
  };
}

/**
 * Can fill the screen with what is in it, which stays mounted. It is left with
 * Escape, or when this is unmounted.
 */
export function FullScreenArea({ children }: { children: ReactNode }) {
  const [isOn, setIsOn] = useState(false);
  const area = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOn) {
      return undefined;
    }
    const showOthers = hideOthers(area.current!);
    const leave = enterFullScreen(() => setIsOn(false));
    // The browser has its own Escape, if it could be made full screen.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        setIsOn(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      leave();
      showOthers();
    };
  }, [isOn]);

  const value = useMemo(
    () => ({ isOn, toggle: () => setIsOn(current => !current) }),
    [isOn],
  );
  return (
    <FullScreenContext.Provider value={value}>
      <div
        ref={area}
        style={
          isOn
            ? {
                position: 'fixed',
                inset: 0,
                // Above the sidebar, and below dialogs, which come later.
                zIndex: 1000,
                boxSizing: 'border-box',
                padding: 'var(--bui-space-4)',
                overflow: 'auto',
                overscrollBehavior: 'contain',
                background: 'var(--bui-bg-app)',
              }
            : undefined
        }
      >
        {children}
      </div>
    </FullScreenContext.Provider>
  );
}
