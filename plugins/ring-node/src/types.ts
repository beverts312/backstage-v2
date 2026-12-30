import {
  RingDevice,
  RingEvent,
  RingEventKind,
  RingLinkStatus,
  RingRecordedEvent,
} from '@beverts312/backstage-plugin-ring-common';
import { Readable } from 'node:stream';

/**
 * Keeps one text, which is encrypted already.
 *
 * @public
 */
export interface RingLinkStore {
  read(): Promise<string | undefined>;
  /**
   * Gives `change` what is stored, and stores what it gives, or nothing for `undefined`.
   * Until that is done, no one else can change it, also no other backend. If `change`
   * throws, all stays as it was, and this throws the same.
   */
  update(
    change: (stored: string | undefined) => Promise<string | undefined>,
  ): Promise<void>;
}

/**
 * Tokens that Ring sent, but that nobody has linked yet.
 *
 * @public
 */
export interface RingUnclaimedLink {
  accountId: string;
  /** Encrypted with `ring.tokenKey`. */
  sealed: string;
}

/**
 * Something that Ring sent, with a signature that is right.
 *
 * @public
 */
export interface RingWebhook {
  /** The same if Ring sends it again. */
  requestId: string;
  accountId: string;
  /** When it happened. */
  at: Date;
  /** What to tell others. Undefined if it isn't of the linked account, or isn't of use. */
  event?: RingEvent;
  /** Whether someone removed the app from the account. */
  isUnlink: boolean;
}

/** @public */
export interface RingEventPage {
  /** The newest first. */
  events: RingRecordedEvent[];
  /** For the next page. Undefined if this is the last. */
  nextCursor?: string;
}

/** @public */
export interface RingRecordingRequest {
  deviceId: string;
  start: Date;
  /** At most 15 minutes after `start`. `splitRecording` makes parts of more. */
  end: Date;
  /** Whether to include sound. It is left out if there is none. */
  audio?: boolean;
}

/** @public */
export interface RingRecording {
  /** An MP4. Destroy it if you don't read all of it. */
  stream: Readable;
  /** In bytes, if Ring says so. */
  size?: number;
  /** Whether Ring only has some of what was asked for. */
  isPartial: boolean;
}

/** @public */
export interface RingSnapshot {
  data: Buffer;
  contentType: string;
  takenAt?: Date;
}

/** @public */
export interface RingLiveSession {
  /** The SDP answer, for the browser. */
  answer: string;
  /** To end it with `endLive`. Keep it in the backend. */
  sessionUrl: string;
}

/**
 * The doorbells and cameras of the linked Ring account. It is the same for every plugin
 * in the backend. **It doesn't check permissions**, so its users have to.
 *
 * Methods throw
 *
 * - a `RingLinkError` if no account is linked, or its link has expired;
 * - a `NotFoundError` for what Ring doesn't have, or that is from before the link;
 * - a `RingNotReadyError` for a recording that Ring isn't done with;
 * - a `RingRateLimitError` after too many requests;
 * - a `ServiceUnavailableError` if Ring can't be used.
 *
 * @public
 */
export interface RingService {
  /** Whether Ring is set up in the config. It may still have no linked account. */
  isConfigured(): boolean;
  getLinkStatus(): Promise<RingLinkStatus>;
  /**
   * Sets where the link is kept. Only for the backend of the Ring plugin. Until then,
   * nothing can be asked of Ring.
   */
  useLinkStore(store: RingLinkStore): void;

  /**
   * Exchanges the code that Ring sends to link an account. The result does nothing until
   * `claimLink` has it. Throws an `InputError` if the code is for another app, or Ring
   * doesn't accept it. Only for the backend of the Ring plugin.
   */
  receiveCode(request: {
    clientId: string;
    code: string;
  }): Promise<RingUnclaimedLink>;
  /**
   * Links the account that Ring sent someone to the link page for, instead of the one that
   * is linked now. **Check first who it is.** Only for the backend of the Ring plugin.
   *
   * @param request - `nonce` and `time` are from the URL of the link page.
   * @returns The one that is linked now.
   */
  claimLink(request: {
    nonce: string;
    time: string;
    unclaimed: RingUnclaimedLink[];
  }): Promise<RingUnclaimedLink>;
  /**
   * Forgets the tokens. Ring only lets the owner of the account remove the app there. Only
   * for the backend of the Ring plugin.
   *
   * @param only - Leaves the link of another account, or one that was made later.
   * @returns Whether it was forgotten.
   */
  unlink(only?: { accountId: string; before: Date }): Promise<boolean>;
  /**
   * Checks and reads a webhook. Throws an `AuthenticationError` if Ring didn't sign it, and
   * an `InputError` if it isn't what Ring sends. Only for the backend of the Ring plugin.
   *
   * @param body - As it was received.
   * @param signature - The header `X-Signature`.
   */
  readWebhook(
    body: Buffer,
    signature: string | undefined,
  ): Promise<RingWebhook>;

  /** Doorbells and cameras. Other devices are left out, and Ring leaves out those with end-to-end encryption. */
  listDevices(): Promise<RingDevice[]>;
  /**
   * What a device recorded since the account was linked. With `kinds`, a page can have few
   * events or none, and still have a next one.
   */
  listEvents(
    deviceId: string,
    options?: { kinds?: RingEventKind[]; cursor?: string },
  ): Promise<RingEventPage>;
  /**
   * Streams a recording. In the first 2 minutes after its end, a `NotFoundError` can
   * also mean that it isn't there yet.
   */
  openRecording(request: RingRecordingRequest): Promise<RingRecording>;
  /** The last image of the past day, or the one at a time. Doesn't take a new one. */
  getSnapshot(deviceId: string, options?: { at?: Date }): Promise<RingSnapshot>;
  /**
   * Starts live video for the SDP offer of a browser. It ends by itself after 30 seconds
   * on battery, and 60 on mains power.
   */
  startLive(deviceId: string, offer: string): Promise<RingLiveSession>;
  /** Ends live video. It is fine if it has ended already. */
  endLive(sessionUrl: string): Promise<void>;

  /** Calls `listener` when something happens. Returns a function to stop. */
  subscribe(listener: (event: RingEvent) => void): () => void;
  /** Tells all listeners. Only for the backend of the Ring plugin, which hears it from Ring. */
  publish(event: RingEvent): void;
}
