import { CSSProperties, useEffect, useRef } from 'react';

/** If it fails again this soon after a reload, reloading doesn't help. */
const RETRY_MS = 10_000;

/** Where to go on after the file is loaded. */
interface Position {
  time: number;
  playing: boolean;
  rate: number;
}

/**
 * Plays audio or video. A file in a bucket is loaded from a URL that stops working
 * after a while, and then it is loaded again and goes on at the same time. It also
 * does so if `src` changes to another version.
 */
export function TimedPlayer(props: {
  type: 'audio' | 'video';
  src: string;
  title: string;
  poster?: string;
  captions: Array<{ url: string; label: string }>;
  /** Called if the file can't be loaded or played. */
  onFail: () => void;
}) {
  const { type, src, title, poster, captions, onFail } = props;
  const element = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const resume = useRef<Position>();
  const loaded = useRef(false);
  const lastRetry = useRef(-Infinity);

  const load = (url: string) => {
    const player = element.current!;
    // If it is still loading, the place to go to is the one it had before.
    resume.current ??= {
      time: player.currentTime,
      playing: !player.paused,
      rate: player.playbackRate,
    };
    loaded.current = false;
    player.src = url;
    player.load();
  };

  // Not as an attribute, as React would replace it before we know the time.
  useEffect(() => {
    lastRetry.current = -Infinity;
    load(src);
  }, [src]);

  useEffect(() => {
    const player = element.current!;
    return () => {
      // Otherwise it can go on loading after it is off the page.
      player.removeAttribute('src');
      player.load();
    };
  }, []);

  const onLoadedMetadata = () => {
    const player = element.current!;
    const position = resume.current;
    loaded.current = true;
    resume.current = undefined;
    if (position?.time) {
      player.currentTime = position.time;
    }
    if (position) {
      player.playbackRate = position.rate;
    }
    if (position?.playing) {
      // The browser may want a click first.
      player.play()?.catch(() => {});
    }
  };

  const onError = () => {
    if (!element.current?.getAttribute('src')) {
      return;
    }
    const now = Date.now();
    if (loaded.current && now - lastRetry.current > RETRY_MS) {
      lastRetry.current = now;
      load(src);
    } else {
      onFail();
    }
  };

  const Player = type;
  const style: CSSProperties = {
    display: 'block',
    width: '100%',
    ...(type === 'video' ? { maxHeight: '70vh', background: 'black' } : {}),
  };
  return (
    <Player
      ref={element}
      controls
      preload="metadata"
      aria-label={title}
      style={style}
      onLoadedMetadata={onLoadedMetadata}
      onError={onError}
      {...(type === 'video' ? { poster, playsInline: true } : {})}
    >
      {captions.map(({ url, label }) => (
        <track key={url} kind="captions" src={url} label={label} />
      ))}
    </Player>
  );
}
