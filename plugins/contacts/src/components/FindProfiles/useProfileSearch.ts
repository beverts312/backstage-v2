import { useApi } from '@backstage/frontend-plugin-api';
import { ProfileSearch } from '@beverts312/backstage-plugin-contacts-common';
import { useEffect, useState } from 'react';
import { peopleApiRef } from '../../api';

const POLL_MS = 1500;

/**
 * The latest search for a person, also one from before the page was loaded, and
 * follows it until it ends.
 */
export function useProfileSearch(name: string) {
  const peopleApi = useApi(peopleApiRef);
  const [search, setSearch] = useState<ProfileSearch>();
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<Error>();

  useEffect(() => {
    let isGone = false;
    peopleApi
      .getLatestProfileSearch(name)
      .then(
        latest => !isGone && setSearch(latest),
        e => !isGone && setError(e),
      )
      .finally(() => !isGone && setIsLoading(false));
    return () => {
      isGone = true;
    };
  }, [peopleApi, name]);

  const runningId = search?.state === 'running' ? search.id : undefined;
  useEffect(() => {
    if (!runningId) {
      return undefined;
    }
    let isGone = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const latest = await peopleApi.getProfileSearch(name, runningId);
        if (!isGone) {
          setSearch(latest);
          setError(undefined);
        }
      } catch (e) {
        // It goes on in Temporal, so this does too.
        if (!isGone) {
          setError(e as Error);
        }
      }
      if (!isGone) {
        timer = setTimeout(poll, POLL_MS);
      }
    };
    timer = setTimeout(poll, POLL_MS);
    return () => {
      isGone = true;
      clearTimeout(timer);
    };
  }, [peopleApi, name, runningId]);

  async function attempt(action: () => Promise<void>) {
    setIsBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (e) {
      setError(e as Error);
    } finally {
      setIsBusy(false);
    }
  }

  return {
    search,
    isLoading,
    /** Whether it is being started or stopped. */
    isBusy,
    error,
    start: (usernames: string[]) =>
      attempt(async () =>
        setSearch(await peopleApi.startProfileSearch(name, usernames)),
      ),
    cancel: (id: string) =>
      attempt(() => peopleApi.cancelProfileSearch(name, id)),
    /** To start another one. */
    clear: () => {
      setSearch(undefined);
      setError(undefined);
    },
  };
}
