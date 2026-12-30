import { Entity } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { useEffect, useRef, useState } from 'react';
import { MediaApi, mediaApiRef } from '../../api';
import { messageOf } from '../EditAsset/useSave';

async function linkAsset(mediaApi: MediaApi, asset: Entity, refs: string[]) {
  const info = await mediaApi.getEditInfo(asset.metadata);
  if (!info.isEditable) {
    throw new Error(
      info.problem ?? `It can't be changed here, but in ${info.source}`,
    );
  }
  const relatedTo = [...new Set([...info.relatedTo, ...refs])];
  if (relatedTo.length > info.relatedTo.length) {
    await mediaApi.updateAsset(asset.metadata, info.version, { relatedTo });
  }
}

export interface LinkState {
  status: 'idle' | 'running' | 'finished';
  /** How many it was started for. */
  total: number;
  done: Entity[];
  failed: Array<{ asset: Entity; message: string }>;
  isStopping: boolean;
}

/** Relates assets to entities, besides those that they are related to already. */
export function useLinkAssets(onLinked?: (assets: Entity[]) => void) {
  const mediaApi = useApi(mediaApiRef);
  const [state, setState] = useState<LinkState>({
    status: 'idle',
    total: 0,
    done: [],
    failed: [],
    isStopping: false,
  });
  const shouldStop = useRef(false);
  const isGone = useRef(false);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  async function link(assets: Entity[], refs: string[]) {
    shouldStop.current = false;
    const done: Entity[] = [];
    const failed: LinkState['failed'] = [];
    const show = (status: LinkState['status']) => {
      if (!isGone.current) {
        setState({
          status,
          total: assets.length,
          done: [...done],
          failed: [...failed],
          isStopping: shouldStop.current,
        });
      }
    };
    show('running');
    // One by one, as each can be a commit to the same repo.
    for (const asset of assets) {
      if (shouldStop.current || isGone.current) {
        break;
      }
      try {
        await linkAsset(mediaApi, asset, refs);
        done.push(asset);
      } catch (error) {
        failed.push({ asset, message: messageOf(error as Error) });
      }
      show('running');
    }
    show('finished');
    if (done.length) {
      onLinked?.(done);
    }
  }

  return {
    state,
    link,
    stop: () => {
      shouldStop.current = true;
      setState(now => ({ ...now, isStopping: true }));
    },
  };
}
