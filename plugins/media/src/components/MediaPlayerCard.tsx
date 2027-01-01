import { useApi } from '@backstage/frontend-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Alert, Button, Flex, Link, Select, Skeleton } from '@backstage/ui';
import {
  MediaAssetSpec,
  getMediaAssetSpec,
  pickPlayableFile,
} from '@beverts312/backstage-plugin-media-common';
import {
  canPlay,
  useFileUrls,
  useMediaCookie,
} from '@beverts312/backstage-plugin-media-react';
import { useState } from 'react';
import { MediaFileProblem, mediaApiRef } from '../api';
import { nameFile } from '../format';
import { isVersion } from '../playable';
import { TitledCard } from './Fields';
import { TimedPlayer } from './TimedPlayer';
import { useCaptionUrls } from './useMedia';

const PROBLEMS: Record<MediaFileProblem, { title: string; text: string }> = {
  missing: {
    title: 'File not found',
    text: 'It is no longer in its store.',
  },
  unavailable: {
    title: "This file can't be loaded right now",
    text: 'Its store may be offline. Try again later.',
  },
  unplayable: {
    title: "Your browser can't play this file",
    text: 'You can download it, and open it in another app.',
  },
};

const TITLES = { audio: 'Listen', image: 'View', video: 'Watch' };

/**
 * Entity page card that plays the audio or video of a media asset, or shows its
 * image.
 *
 * @public
 */
export function MediaPlayerCard() {
  const { entity } = useEntity();
  const spec = getMediaAssetSpec(entity);
  if (!spec?.success) {
    return null;
  }
  const { namespace, name, title = name } = entity.metadata;
  return (
    <TitledCard title={TITLES[spec.data.type]}>
      {/* Another asset starts anew, and doesn't keep the file and time. */}
      <Player key={`${namespace}/${name}`} spec={spec.data} title={title} />
    </TitledCard>
  );
}

function Player({ spec, title }: { spec: MediaAssetSpec; title: string }) {
  const { entity } = useEntity();
  const mediaApi = useApi(mediaApiRef);
  const cookie = useMediaCookie();
  const { type, files } = spec;
  const urls = useFileUrls(entity, files.length);
  const [chosen, setChosen] = useState<number>();
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState<{
    index: number;
    problem: MediaFileProblem;
  }>();

  const withRole = (role: string) =>
    files.flatMap((file, index) =>
      file.role === role && urls?.[index]
        ? [{ url: urls[index].url, label: nameFile(file) }]
        : [],
    );
  const ready = cookie.status === 'ready' && urls !== undefined;
  const captions = ready ? withRole('captions') : [];
  const captionUrls = useCaptionUrls(captions.map(({ url }) => url));
  const cover = withRole('thumbnail')[0]?.url;

  if (cookie.status === 'error') {
    return (
      <div role="alert">
        <Alert
          status="danger"
          title="The files can't be loaded right now"
          customActions={
            <Button size="small" variant="secondary" onPress={cookie.retry}>
              Try again
            </Button>
          }
        />
      </div>
    );
  }
  if (!ready) {
    return (
      <Skeleton
        style={{ width: '100%', height: type === 'audio' ? 54 : 240 }}
      />
    );
  }

  const versions = files.flatMap((file, index) =>
    isVersion(spec, file) ? [{ file, index }] : [],
  );
  const best = pickPlayableFile(spec, canPlay);
  const index = chosen ?? (best && files.indexOf(best));
  const problem = failure?.index === index ? failure?.problem : undefined;

  const fail = async (failed: number) =>
    setFailure({
      index: failed,
      problem: await mediaApi.diagnose(urls[failed].url),
    });
  const retry = () => {
    setFailure(undefined);
    setAttempt(attempt + 1);
  };

  let content;
  if (index === undefined) {
    content = (
      <Alert
        status="info"
        title={
          versions.length
            ? "Your browser can't play this format"
            : `There is no ${type} file to play`
        }
        description={
          versions.length
            ? 'You can choose a file and try it anyway, or download it.'
            : undefined
        }
      />
    );
  } else if (problem) {
    content = (
      <div role="alert">
        <Alert
          status={problem === 'unplayable' ? 'warning' : 'danger'}
          title={PROBLEMS[problem].title}
          description={PROBLEMS[problem].text}
          customActions={
            problem === 'unplayable' ? (
              <Link href={urls[index].downloadUrl} target="_blank">
                Download
              </Link>
            ) : (
              <Button size="small" variant="secondary" onPress={retry}>
                Try again
              </Button>
            )
          }
        />
      </div>
    );
  } else if (type === 'image') {
    content = (
      <img
        key={attempt}
        src={urls[index].url}
        alt={title}
        onError={() => fail(index)}
        style={{
          display: 'block',
          maxWidth: '100%',
          maxHeight: '70vh',
          margin: '0 auto',
        }}
      />
    );
  } else {
    content = (
      <TimedPlayer
        key={attempt}
        type={type}
        src={urls[index].url}
        title={title}
        poster={cover}
        captions={captions.flatMap(({ label }, i) =>
          captionUrls[i] ? [{ url: captionUrls[i], label }] : [],
        )}
        onFail={() => fail(index)}
      />
    );
  }

  return (
    <Flex direction="column" gap="4">
      {type === 'audio' && cover && <Cover src={cover} />}
      {content}
      {(versions.length > 1 ||
        (versions.length > 0 && index === undefined)) && (
        <Select
          label="File"
          selectedKey={index === undefined ? null : String(index)}
          onSelectionChange={key => {
            setChosen(Number(key));
            setFailure(undefined);
          }}
          options={versions.map(version => ({
            id: String(version.index),
            label: `${nameFile(version.file)} · ${version.file.mimeType}`,
          }))}
        />
      )}
    </Flex>
  );
}

/** The picture of an audio asset. It says nothing that the title doesn't. */
function Cover({ src }: { src: string }) {
  const [broken, setBroken] = useState(false);
  return broken ? null : (
    <img
      src={src}
      alt=""
      onError={() => setBroken(true)}
      style={{
        display: 'block',
        maxWidth: '100%',
        maxHeight: 320,
        margin: '0 auto',
      }}
    />
  );
}
