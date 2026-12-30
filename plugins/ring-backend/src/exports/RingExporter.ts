import { LoggerService } from '@backstage/backend-plugin-api';
import { RingService } from '@beverts312/backstage-plugin-ring-node';
import {
  StorageBucket,
  StorageService,
} from '@beverts312/backstage-plugin-storage-node';
import { ExportFailure, toProblem } from './errors';
import {
  ExportedFile,
  ExportStore,
  LEASE_MS,
  StoredExport,
} from './ExportStore';
import { hashOf, toKey } from './names';

const AT_ONCE = 2;
const LOOK_EVERY_MS = 5_000;
const MAX_ATTEMPTS = 10;
const FIRST_WAIT_MS = 10_000;
const MAX_WAIT_MS = 10 * 60_000;
/** Until then, Ring may only not have the recording yet. */
const SETTLED_MS = 3 * 60_000;

/** The most that Ring gives at once. */
const MAX_PART_MS = 15 * 60_000;
/** A part of this is tried also if it seems too large. */
const TRIED_PART_MS = 60_000;
const MIN_PART_MS = 5_000;
/** The most that was seen. Parts that are larger after all are split. */
const BYTES_PER_MS = 25_000_000 / 60_000;

/** In the metadata of each file, to know it again. */
const EVENT = 'ring-event';
const END = 'ring-end';
const PARTIAL = 'ring-partial';

/** The stop of the backend, or another one that runs this export now. */
class Interrupted extends Error {}

/**
 * Copies recordings from Ring to buckets, a few at a time. A file only shows in a bucket
 * once all of it is there, and what is done is stored after each, so that a restart goes on
 * from there.
 */
export class RingExporter {
  private readonly running = new Map<AbortController, Promise<void>>();
  private isLooking = false;
  private isStopped = false;
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly options: {
      exports: ExportStore;
      logger: LoggerService;
      ring: RingService;
      storage: StorageService;
      onChange: () => void;
      firstWaitMs?: number;
    },
  ) {}

  start() {
    this.timer = setInterval(() => this.look(), LOOK_EVERY_MS);
    this.timer.unref();
    this.look();
  }

  /** What was running is done from the start of its part by the next backend. */
  async stop() {
    this.isStopped = true;
    clearInterval(this.timer);
    for (const controller of this.running.keys()) {
      controller.abort(new Interrupted());
    }
    await Promise.all(this.running.values());
  }

  /** Starts those that are due. Call it when there is a new one, not to wait. */
  look() {
    this.lookNow().catch(error =>
      this.options.logger.error('Could not look for Ring exports', error),
    );
  }

  private async lookNow() {
    if (this.isLooking) {
      return;
    }
    this.isLooking = true;
    try {
      while (!this.isStopped && this.running.size < AT_ONCE) {
        const item = await this.options.exports.claim();
        if (!item) {
          return;
        }
        const controller = new AbortController();
        const run = this.run(item, controller)
          .catch(error =>
            // Its lease ends, so it is tried again.
            this.options.logger.error('A Ring export stopped', error),
          )
          .finally(() => {
            this.running.delete(controller);
            this.look();
          });
        this.running.set(controller, run);
        if (this.isStopped) {
          controller.abort(new Interrupted());
        }
      }
    } finally {
      this.isLooking = false;
    }
  }

  private async run(item: StoredExport, controller: AbortController) {
    const { exports, logger, onChange } = this.options;
    const alive = setInterval(() => {
      exports.update(item).then(
        isOurs => !isOurs && controller.abort(new Interrupted()),
        error => logger.warn('Could not keep a Ring export', error),
      );
    }, LEASE_MS / 3);
    onChange();
    try {
      await this.copy(item, controller.signal);
      await exports.update(item, { status: 'done', error: null });
    } catch (error) {
      if (controller.signal.aborted) {
        // Does nothing if another backend has it now.
        await exports.update(item, { status: 'queued', nextAt: new Date() });
        return;
      }
      await this.handle(item, error);
    } finally {
      clearInterval(alive);
      onChange();
    }
  }

  private async handle(item: StoredExport, error: unknown) {
    const { exports, logger, firstWaitMs = FIRST_WAIT_MS } = this.options;
    const { message, canPass, isUnknown } = toProblem(error);
    if (isUnknown) {
      logger.warn(
        `Could not write a Ring recording to ${item.bucketRef}: ${error}`,
      );
    }
    const isNew =
      (error as Error)?.name === 'NotFoundError' &&
      Date.now() - item.end.getTime() < SETTLED_MS;
    const attempts = item.attempts + 1;
    if ((canPass || isNew) && attempts < MAX_ATTEMPTS) {
      const wait = Math.min(firstWaitMs * 2 ** item.attempts, MAX_WAIT_MS);
      await exports.update(item, {
        status: 'queued',
        error: message,
        attempts,
        nextAt: new Date(Date.now() + wait),
      });
      return;
    }
    await exports.update(item, { status: 'failed', error: message, attempts });
  }

  private async copy(item: StoredExport, signal: AbortSignal) {
    const { exports, onChange, storage } = this.options;
    const bucket = await storage.connect(item.target);
    let partMs = Math.min(
      MAX_PART_MS,
      Math.max(TRIED_PART_MS, storage.maxUploadBytes / BYTES_PER_MS),
    );
    for (;;) {
      const at = new Date(item.files.at(-1)?.end ?? item.start);
      const left = item.end.getTime() - at.getTime();
      if (left <= 0) {
        return;
      }
      // Of the same length, so that the last one isn't tiny.
      const length = Math.ceil(left / Math.ceil(left / partMs));
      let file: ExportedFile;
      try {
        file = await this.copyPart(item, bucket, signal, {
          start: at,
          end: new Date(at.getTime() + length),
        });
      } catch (error) {
        if ((error as Error).name !== 'ObjectTooLargeError') {
          throw error;
        }
        if (length < 2 * MIN_PART_MS) {
          throw new ExportFailure(
            'The recording is too large, also in short parts. storage.maxUploadBytes is the limit',
          );
        }
        partMs = length / 2;
        continue;
      }
      item.files.push(file);
      item.attempts = 0;
      if (!(await exports.update(item, { files: item.files, attempts: 0 }))) {
        throw new Interrupted();
      }
      onChange();
    }
  }

  private async copyPart(
    item: StoredExport,
    bucket: StorageBucket,
    signal: AbortSignal,
    { start, end }: { start: Date; end: Date },
  ): Promise<ExportedFile> {
    signal.throwIfAborted();
    const key = toKey({ ...item, start });
    /** The file, if an earlier try wrote it. */
    const find = async (): Promise<ExportedFile | undefined> => {
      const info = await bucket.head(key);
      if (!info) {
        return undefined;
      }
      const { metadata } = info;
      const writtenEnd = new Date(metadata[END]);
      if (metadata[EVENT] !== hashOf(item.eventId) || !(writtenEnd > start)) {
        throw new ExportFailure(
          `There already is another file with the name ${key}`,
        );
      }
      return {
        key,
        size: info.size,
        isPartial: metadata[PARTIAL] === 'true',
        end: writtenEnd.toISOString(),
      };
    };
    const found = await find();
    if (found) {
      return found;
    }
    const { stream, isPartial } = await this.options.ring.openRecording({
      deviceId: item.deviceId,
      start,
      end,
      audio: item.audio,
    });
    // The bucket's error doesn't always say that it was this.
    let streamError: Error | undefined;
    stream.on('error', error => {
      streamError ??= error;
    });
    const onAbort = () => stream.destroy(signal.reason);
    signal.addEventListener('abort', onAbort);
    if (signal.aborted) {
      onAbort();
    }
    try {
      const { size } = await bucket.put(key, stream, {
        contentType: 'video/mp4',
        metadata: {
          [EVENT]: hashOf(item.eventId),
          [END]: end.toISOString(),
          [PARTIAL]: String(isPartial),
        },
        ifMatch: null,
      });
      return { key, size, isPartial, end: end.toISOString() };
    } catch (error) {
      if ((error as Error).name === 'ObjectTooLargeError') {
        throw error;
      }
      // Another try wrote it just now.
      const other =
        (error as Error).name === 'ConflictError' ? await find() : undefined;
      if (other) {
        return other;
      }
      throw streamError ?? error;
    } finally {
      signal.removeEventListener('abort', onAbort);
      stream.destroy();
    }
  }
}
