import { useApi } from '@backstage/frontend-plugin-api';
import { StorageObjectList } from '@beverts312/backstage-plugin-storage-common';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BucketName, storageApiRef } from '../api';

interface State {
  /** All pages so far, as one. */
  list?: StorageObjectList;
  error?: Error;
  isLoading: boolean;
}

/** What is in a folder: the first page, and more when asked. */
export function useObjects({ namespace, name }: BucketName, folder: string) {
  const storageApi = useApi(storageApiRef);
  const [state, setState] = useState<State>({ isLoading: true });
  /** Which load is the latest. Answers to those before it come too late. */
  const latest = useRef(0);

  const load = useCallback(
    async (before?: StorageObjectList) => {
      const id = ++latest.current;
      setState({ list: before, isLoading: true });
      let next: State;
      try {
        const page = await storageApi.listObjects(
          { namespace, name },
          folder,
          before?.nextPageToken,
        );
        next = {
          isLoading: false,
          list: {
            ...page,
            folders: [...(before?.folders ?? []), ...page.folders],
            objects: [...(before?.objects ?? []), ...page.objects],
          },
        };
      } catch (error) {
        next = { list: before, error: error as Error, isLoading: false };
      }
      if (id === latest.current) {
        setState(next);
      }
    },
    [storageApi, namespace, name, folder],
  );

  useEffect(() => {
    // Not a DOM node, so the cleanup has to see the current value.
    const counter = latest;
    load();
    return () => {
      counter.current++;
    };
  }, [load]);

  return {
    ...state,
    reload: () => load(),
    loadMore: () => load(state.list),
  };
}
