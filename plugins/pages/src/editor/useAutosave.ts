import { ResponseError } from '@backstage/errors';
import {
  PageContent,
  PageWithContent,
  SavePageContentRequest,
} from '@beverts312/backstage-plugin-pages-common';
import { useCallback, useEffect, useRef, useState } from 'react';

/** What the user has typed: the page's title and content. */
export interface Draft {
  title: string;
  content: PageContent;
}

/**
 * Where the user's changes stand.
 *
 * - `saved`: everything is saved.
 * - `unsaved`: changes are waiting to be saved, or cannot be saved yet
 *   because the title is empty.
 * - `saving`: a save is in flight.
 * - `error`: the last save failed; the next change or `retry` tries again.
 * - `conflict`: someone else saved the page since it was loaded. Nothing is
 *   saved until the conflict is resolved with `keepMine` or `takeTheirs`.
 */
export type AutosaveStatus =
  | 'saved'
  | 'unsaved'
  | 'saving'
  | 'error'
  | 'conflict';

/** How long to wait after the last change before saving. */
export const AUTOSAVE_DELAY_MS = 1500;

/** Whether a draft can be saved at all. */
export function isSavable(draft: Draft) {
  return draft.title.trim().length > 0;
}

function isConflict(error: unknown) {
  return error instanceof ResponseError && error.statusCode === 409;
}

/**
 * Saves a page's draft a moment after the user stops changing it, one save
 * at a time, each based on the revision the previous one created. A save
 * based on a revision that is no longer the latest is rejected by the
 * backend, which stops autosaving until the conflict is resolved.
 */
export function useAutosave({
  initial,
  save,
  delayMs = AUTOSAVE_DELAY_MS,
}: {
  /** The page as loaded; its revision is the base of the first save. */
  initial: PageWithContent;
  save: (request: SavePageContentRequest) => Promise<PageWithContent>;
  delayMs?: number;
}) {
  const [status, setStatus] = useState<AutosaveStatus>('saved');
  const [error, setError] = useState<Error>();
  const [saved, setSaved] = useState(initial);

  const base = useRef(initial.revision.id);
  const pending = useRef<Draft | undefined>(undefined);
  const inFlight = useRef<Promise<void> | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const blocked = useRef(false);
  const mounted = useRef(true);
  const saveRef = useRef(save);
  saveRef.current = save;

  const update = useCallback((next: AutosaveStatus, nextError?: Error) => {
    if (mounted.current) {
      setStatus(next);
      setError(nextError);
    }
  }, []);

  const run = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    if (inFlight.current) {
      return inFlight.current;
    }
    const draft = pending.current;
    if (!draft || blocked.current) {
      return Promise.resolve();
    }
    if (!isSavable(draft)) {
      update('unsaved');
      return Promise.resolve();
    }
    pending.current = undefined;
    update('saving');
    const request = save_(draft);
    inFlight.current = request;
    return request;

    async function save_(sent: Draft) {
      try {
        const result = await saveRef.current({
          baseRevisionId: base.current,
          title: sent.title.trim(),
          content: sent.content,
        });
        base.current = result.revision.id;
        if (mounted.current) {
          setSaved(result);
        }
        inFlight.current = undefined;
        if (pending.current) {
          // Changed while saving: save the newer draft right away.
          update('unsaved');
          await run();
        } else {
          update('saved');
        }
      } catch (e) {
        inFlight.current = undefined;
        // Keep the newest unsaved draft, whichever that is.
        pending.current = pending.current ?? sent;
        if (isConflict(e)) {
          blocked.current = true;
          update('conflict', e as Error);
        } else {
          update('error', e as Error);
        }
      }
    }
  }, [update]);

  /** Records a change, to be saved once the user pauses. */
  const change = useCallback(
    (draft: Draft) => {
      pending.current = draft;
      if (blocked.current) {
        return;
      }
      if (!inFlight.current) {
        update('unsaved');
      }
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        run();
      }, delayMs);
    },
    [delayMs, run, update],
  );

  /**
   * Saves any pending change now and waits for saving to finish. Resolves
   * to whether everything is saved.
   */
  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    // A save in flight may leave a newer draft that `run` saves next.
    while (inFlight.current) {
      await inFlight.current;
    }
    await run();
    return !pending.current && !blocked.current;
  }, [run]);

  /**
   * Resolves a conflict by saving the user's draft over the latest
   * revision. The other revision stays in the page's history.
   */
  const keepMine = useCallback(
    async (latest: PageWithContent) => {
      base.current = latest.revision.id;
      blocked.current = false;
      await run();
    },
    [run],
  );

  /** Resolves a conflict by dropping the user's draft for the latest one. */
  const takeTheirs = useCallback(
    (latest: PageWithContent) => {
      clearTimeout(timer.current);
      base.current = latest.revision.id;
      pending.current = undefined;
      blocked.current = false;
      setSaved(latest);
      update('saved');
    },
    [update],
  );

  // Save what is left when the editor goes away, such as when the user
  // follows a link while a change is waiting to be saved.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(timer.current);
      if (pending.current && !blocked.current && !inFlight.current) {
        run().catch(() => {});
      }
    };
  }, [run]);

  return {
    status,
    error,
    /** The page as of the last successful save. */
    saved,
    change,
    flush,
    keepMine,
    takeTheirs,
  };
}
