import { SmartHomeApi } from '../api';

/** Starts the next session this long before the end of one, as that takes some seconds. */
const RENEW_BEFORE_MS = 8_000;
/** A camera with a battery has to wake up first. */
const CONNECT_TIMEOUT_MS = 25_000;
/** For a STUN server that doesn't answer. Those that do take far less. */
const GATHER_TIMEOUT_MS = 3_000;
/** Watching uses a battery, so nobody should do it by accident. */
export const WATCH_MS = 5 * 60_000;
export const ASK_BEFORE_MS = 30_000;

/** The browser and the camera found no way to each other. */
export class LiveConnectionError extends Error {
  name = 'LiveConnectionError';
}

/** How many candidates of each type are in an SDP, such as `1 host, 1 srflx`. */
function countCandidates(sdp = ''): string {
  const types = [...sdp.matchAll(/^a=candidate:.* typ (\w+)/gm)].map(
    ([, type]) => type,
  );
  return (
    [...new Set(types)]
      .map(type => `${types.filter(one => one === type).length} ${type}`)
      .join(', ') || 'none'
  );
}

/** How far a connection came, for whoever has to find out why. Has no addresses. */
async function describe(connection: RTCPeerConnection): Promise<string> {
  let packets = 0;
  let frames = 0;
  (await connection.getStats()).forEach(stat => {
    if (stat.type === 'inbound-rtp' && stat.kind === 'video') {
      packets += stat.packetsReceived ?? 0;
      frames += stat.framesDecoded ?? 0;
    }
  });
  return [
    `connection ${connection.connectionState}`,
    `ICE ${connection.iceConnectionState}`,
    `candidates of the browser: ${countCandidates(
      connection.localDescription?.sdp,
    )}`,
    `of the camera: ${countCandidates(connection.remoteDescription?.sdp)}`,
    `video: ${packets} packets, ${frames} images`,
  ].join('; ');
}

export interface LiveState {
  status: 'starting' | 'playing' | 'stopped' | 'failed';
  /** One, or two while the next one starts. The first shows video. */
  videos: Array<{ key: number; media: MediaStream }>;
  /** It stops soon, unless `watchOn` is called. */
  isAsking: boolean;
  error?: Error;
  /** Why it stopped by itself. */
  reason?: 'hidden' | 'limit';
}

interface Session {
  key: number;
  connection: RTCPeerConnection;
  media: MediaStream;
  id?: string;
  /** When the vendor ends it, in ms since 1970. */
  endsAt: number;
  isPlaying: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

export const START: LiveState = {
  status: 'starting',
  videos: [],
  isAsking: false,
};

/** Resolves when all candidates are in the offer, as vendors take them only there. */
const gathered = (connection: RTCPeerConnection) =>
  new Promise<void>(resolve => {
    const timer = setTimeout(resolve, GATHER_TIMEOUT_MS);
    const check = () => {
      if (connection.iceGatheringState === 'complete') {
        clearTimeout(timer);
        resolve();
      }
    };
    connection.addEventListener('icegatheringstatechange', check);
    check();
  });

/**
 * Plays live video of a device, straight from its vendor. A session can last a minute
 * or less, so the next one starts before that, and takes over when it plays.
 */
export class LivePlayer {
  private state = START;
  private sessions: Session[] = [];
  private count = 0;
  /** Of the last session, also if it is over, so that the next one follows it. */
  private lastId?: string;
  private limits: Array<ReturnType<typeof setTimeout>> = [];
  private next?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly options: {
      api: Pick<SmartHomeApi, 'startLive' | 'endLive'>;
      entityRef: string;
      stunServers: string[];
      onChange: (state: LiveState) => void;
    },
  ) {}

  start() {
    this.close();
    this.lastId = undefined;
    this.update(START);
    this.watchOn();
    void this.connect();
  }

  /** Starts the time again after which it stops. */
  watchOn() {
    this.limits.forEach(clearTimeout);
    this.limits = [
      setTimeout(
        () => this.update({ isAsking: true }),
        WATCH_MS - ASK_BEFORE_MS,
      ),
      setTimeout(() => this.stop('limit'), WATCH_MS),
    ];
    this.update({ isAsking: false });
  }

  stop(reason?: LiveState['reason']) {
    if (this.isOver()) {
      return;
    }
    this.close();
    this.update({ ...START, status: 'stopped', reason });
  }

  /** Call it when a video shows its first image. */
  handlePlaying(key: number) {
    const session = this.sessions.find(one => one.key === key);
    if (!session || session.isPlaying) {
      return;
    }
    session.isPlaying = true;
    clearTimeout(session.timer);
    this.sessions.filter(one => one.key < key).forEach(one => this.end(one));
    this.connectAt(session.endsAt - RENEW_BEFORE_MS);
    this.update({ status: 'playing' });
  }

  private isOver = () =>
    this.state.status === 'stopped' || this.state.status === 'failed';

  private update(change: Partial<LiveState>) {
    this.state = {
      ...this.state,
      ...change,
      videos: this.sessions.map(({ key, media }) => ({ key, media })),
    };
    this.options.onChange(this.state);
  }

  private connectAt(time: number) {
    clearTimeout(this.next);
    this.next = setTimeout(
      () => void this.connect(),
      Math.max(0, time - Date.now()),
    );
  }

  private async connect() {
    const { api, entityRef, stunServers } = this.options;
    const follows = this.lastId;
    let connection: RTCPeerConnection;
    try {
      connection = new RTCPeerConnection({
        iceServers: stunServers.length ? [{ urls: stunServers }] : [],
      });
    } catch {
      this.fail(new LiveConnectionError('This browser has no WebRTC'));
      return;
    }
    const session: Session = {
      key: ++this.count,
      connection,
      media: new MediaStream(),
      endsAt: Infinity,
      isPlaying: false,
    };
    const isGone = () => !this.sessions.includes(session);
    this.sessions.push(session);
    connection.addEventListener('track', ({ track }) => {
      session.media.addTrack(track);
    });
    connection.addEventListener('connectionstatechange', () => {
      if (connection.connectionState === 'failed') {
        void this.handleNoConnection(session);
      }
    });
    try {
      connection.addTransceiver('video', { direction: 'recvonly' });
      connection.addTransceiver('audio', { direction: 'recvonly' });
      await connection.setLocalDescription(await connection.createOffer());
      await gathered(connection);
      if (isGone()) {
        return;
      }
      const { id, answer, durationMs } = await api.startLive(entityRef, {
        offer: connection.localDescription!.sdp,
        ...(follows && { follows }),
      });
      if (isGone()) {
        // It was stopped before it had an ID.
        this.endAtVendor(id);
        return;
      }
      session.id = id;
      this.lastId = id;
      session.endsAt = Date.now() + durationMs;
      session.timer = setTimeout(
        () => void this.handleNoConnection(session),
        CONNECT_TIMEOUT_MS,
      );
      await connection.setRemoteDescription({ type: 'answer', sdp: answer });
      if (!isGone()) {
        this.update({});
      }
    } catch (error) {
      this.handleFailure(session, error as Error);
    }
  }

  private async handleNoConnection(session: Session) {
    const details = await describe(session.connection).catch(() => '');
    this.handleFailure(session, new LiveConnectionError(details));
  }

  private handleFailure(session: Session, error: Error) {
    if (!this.sessions.includes(session)) {
      return;
    }
    const wasPlaying = session.isPlaying;
    this.end(session);
    const other = this.sessions.at(-1);
    if (other?.isPlaying) {
      // The next one didn't start. The vendor may only allow it after the end of this one.
      const left = other.endsAt - Date.now();
      if (left > 0) {
        this.connectAt(other.endsAt + 500);
        return;
      }
      this.fail(error);
    } else if (wasPlaying && !other) {
      // Such as after a change of networks.
      this.update({ status: 'starting' });
      this.connectAt(0);
    } else if (!other) {
      this.fail(error);
    }
  }

  private fail(error: Error) {
    this.close();
    this.update({ ...START, status: 'failed', error });
  }

  private close() {
    this.limits.forEach(clearTimeout);
    clearTimeout(this.next);
    [...this.sessions].forEach(session => this.end(session));
  }

  private end(session: Session) {
    this.sessions = this.sessions.filter(one => one !== session);
    clearTimeout(session.timer);
    session.connection.close();
    if (session.id) {
      this.endAtVendor(session.id);
    }
  }

  private endAtVendor(id: string) {
    // It ends by itself anyway.
    this.options.api.endLive(id).catch(() => {});
  }
}
