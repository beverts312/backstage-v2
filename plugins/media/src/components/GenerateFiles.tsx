import { useEntity } from '@backstage/plugin-catalog-react';
import { useApi } from '@backstage/frontend-plugin-api';
import { Button, Flex, Text } from '@backstage/ui';
import { MediaDeriveInfo } from '@beverts312/backstage-plugin-media-common';
import { useCallback, useEffect, useState } from 'react';
import { mediaApiRef } from '../api';

const POLL_MS = 5_000;

const NAMES = { thumbnail: 'thumbnail', proxy: 'copy that browsers can play' };

/** Lets editors have a missing thumbnail or proxy made. Shows nothing otherwise. */
export function GenerateFiles() {
  const { entity } = useEntity();
  const mediaApi = useApi(mediaApiRef);
  const { namespace, name } = entity.metadata;
  const [info, setInfo] = useState<MediaDeriveInfo>();
  const [problem, setProblem] = useState<string>();
  const [isStarting, setStarting] = useState(false);

  const load = useCallback(async () => {
    try {
      return await mediaApi.getDeriveInfo({ namespace, name });
    } catch {
      return undefined; // It is an extra, so the files show without it.
    }
  }, [mediaApi, namespace, name]);

  useEffect(() => {
    let isCurrent = true;
    setInfo(undefined);
    setProblem(undefined);
    load().then(loaded => isCurrent && setInfo(loaded));
    return () => {
      isCurrent = false;
    };
  }, [load]);

  useEffect(() => {
    if (info?.state !== 'running') {
      return undefined;
    }
    let isCurrent = true;
    const timer = setTimeout(async () => {
      const loaded = await load();
      if (isCurrent) {
        // A new object also after a failure, so that it goes on asking.
        setInfo(loaded ?? { ...info });
      }
    }, POLL_MS);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [info, load]);

  if (!info || (!info.missing.length && !info.isArriving)) {
    return null;
  }

  const start = async () => {
    setStarting(true);
    setProblem(undefined);
    try {
      setInfo(await mediaApi.derive({ namespace, name }));
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setStarting(false);
    }
  };

  const { missing, isArriving, state, reason } = info;
  const what = missing.map(kind => `a ${NAMES[kind]}`).join(' and ');
  let message = `This asset has no ${missing
    .map(kind => NAMES[kind])
    .join(' or ')}.`;
  if (state === 'running') {
    message = missing.length ? `Making ${what}…` : 'Almost done…';
  } else if (!missing.length) {
    message =
      "New files are ready. The next scan adds them, unless this asset's own YAML lists its files.";
  } else if (state === 'failed') {
    message = `Could not make ${what}. ${reason ?? ''}`;
  } else if (state === 'unavailable') {
    message += " It can't be made right now, as Temporal can't be reached.";
  } else if (isArriving) {
    message += ' Another new file is ready, for the next scan to add.';
  }
  return (
    <Flex
      justify="between"
      align="center"
      gap="4"
      style={{
        paddingTop: 'var(--bui-space-3)',
        borderTop: '1px solid var(--bui-border-1)',
      }}
    >
      <div role="status" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        <Text variant="body-small" color="secondary">
          {message}
        </Text>
        {problem && (
          <Text as="p" variant="body-small" color="danger">
            Could not start: {problem}
          </Text>
        )}
      </div>
      {missing.length > 0 && state !== 'running' && state !== 'unavailable' && (
        <Button variant="secondary" onPress={start} isDisabled={isStarting}>
          {state === 'failed' ? 'Try again' : 'Generate'}
        </Button>
      )}
    </Flex>
  );
}
