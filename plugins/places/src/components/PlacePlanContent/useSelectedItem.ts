import { useCallback, useEffect, useRef, useState } from 'react';

/** How long a click waits for a second one, which goes to the page instead. */
const DOUBLE_CLICK_MS = 250;

interface Selected {
  ref: string;
  /** Where it is on the plan. */
  anchor: Element;
}

/** The item whose overlay is open. */
export function useSelectedItem() {
  const [selected, setSelected] = useState<Selected>();
  const current = useRef<Selected>();
  current.current = selected;
  const timer = useRef<ReturnType<typeof setTimeout>>();
  /** What the press that a click ends with has closed. */
  const closed = useRef<string>();

  const close = useCallback(() => {
    clearTimeout(timer.current);
    setSelected(undefined);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  return {
    selected,
    close,
    /** Something on the plan is pressed, which may also move what is there. */
    press: useCallback(() => {
      closed.current = current.current?.ref;
      close();
    }, [close]),
    /** After a press, unless it is with the keyboard, so can't be a double click. */
    select: useCallback((next: Selected, isKeyboard = false) => {
      clearTimeout(timer.current);
      if (isKeyboard) {
        setSelected(next);
      } else if (closed.current !== next.ref) {
        timer.current = setTimeout(() => setSelected(next), DOUBLE_CLICK_MS);
      }
      closed.current = undefined;
    }, []),
  };
}
