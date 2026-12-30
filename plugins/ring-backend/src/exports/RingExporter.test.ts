import {
  mockServices,
  TestDatabaseId,
  TestDatabases,
} from '@backstage/backend-test-utils';
import { NotFoundError, ServiceUnavailableError } from '@backstage/errors';
import {
  RingLinkError,
  RingNotReadyError,
  RingRecordingRequest,
  RingService,
} from '@beverts312/backstage-plugin-ring-node';
import {
  createInMemoryStorageService,
  StorageBucket,
  StorageBucketTarget,
  StorageService,
} from '@beverts312/backstage-plugin-storage-node';
import { ConfigReader } from '@backstage/config';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { ExportTarget } from './destination';
import { RingStore } from '../RingStore';
import { NewExport } from './ExportStore';
import { RingExporter } from './RingExporter';

jest.setTimeout(60_000);

const AWS: StorageBucketTarget = {
  vendor: 'aws',
  bucket: 'recordings',
  accountId: '123456789012',
};
const GOOGLE: StorageBucketTarget = { vendor: 'google', bucket: 'recordings' };
const MOUNTS = [{ by: 'component:default/backstage', path: '/media' }];
const NAS: ExportTarget = { filesystem: MOUNTS };
const MINUTE = 60_000;
const START = new Date('2026-12-01T17:08:01.500Z');
const KEY = 'ring/door/2026/12/01/170801Z-motion-';

const item = (change: Partial<NewExport> & { minutes?: number } = {}) => {
  const { minutes = 0.5, ...rest } = change;
  return {
    eventId: 'event-1',
    deviceId: 'door',
    kind: 'motion',
    start: START,
    end: new Date(START.getTime() + minutes * MINUTE),
    audio: true,
    bucketRef: 'resource:default/recordings',
    target: AWS,
    folder: 'ring/door',
    createdBy: 'user:default/me',
    ...rest,
  } as NewExport;
};

describe('RingExporter', () => {
  const databases = TestDatabases.create({
    ids: ['SQLITE_3', 'POSTGRES_18'],
  });
  const stops: Array<() => Promise<void>> = [];
  afterEach(async () => {
    await Promise.all(stops.splice(0).map(stop => stop()));
  });

  async function setup(
    options: {
      databaseId?: TestDatabaseId;
      /** What is at `/media`. */
      folder?: string;
      maxUploadBytes?: number;
      bytesPerSecond?: number;
    } = {},
  ) {
    const {
      databaseId = 'SQLITE_3',
      maxUploadBytes = 1_000_000_000,
      bytesPerSecond = 10,
    } = options;
    const knex = await databases.init(databaseId);
    const { exports } = await RingStore.create(
      mockServices.database.mock({ getClient: async () => knex }),
    );
    const storage = createInMemoryStorageService({
      maxUploadBytes,
      ...(options.folder && {
        config: new ConfigReader({
          storage: {
            mounts: {
              entity: MOUNTS[0].by,
              paths: [{ path: '/media', folder: options.folder }],
            },
          },
        }),
      }),
    });
    const openRecording = jest.fn(
      async ({ start, end }: RingRecordingRequest) => {
        const seconds = (end.getTime() - start.getTime()) / 1000;
        return {
          stream: Readable.from([
            Buffer.alloc(Math.round(seconds * bytesPerSecond), 'x'),
          ]),
          isPartial: false,
        };
      },
    );
    const startExporter = (service: StorageService = storage) => {
      const exporter = new RingExporter({
        exports,
        logger: mockServices.logger.mock(),
        ring: { openRecording } as Partial<RingService> as RingService,
        storage: service,
        onChange: () => {},
        firstWaitMs: 1,
      });
      exporter.start();
      stops.push(() => exporter.stop());
      return exporter;
    };
    const until = async (
      status: string,
      exporter?: RingExporter,
      eventId = 'event-1',
    ) => {
      for (let i = 0; i < 400; i++) {
        const [found] = await exports.listByEvents([eventId]);
        if (found?.status === status) {
          return found;
        }
        exporter?.look();
        await new Promise(done => setTimeout(done, 10));
      }
      throw new Error(
        `Not ${status}: ${JSON.stringify(
          await exports.listByEvents([eventId]),
        )}`,
      );
    };
    const filesIn = async (target: StorageBucketTarget) => {
      const bucket = await storage.connect(target);
      const { objects } = await bucket.list({ prefix: '', recursive: true });
      return objects.map(({ key, size }) => ({ key, size }));
    };
    return {
      exports,
      filesIn,
      knex,
      openRecording,
      startExporter,
      storage,
      until,
    };
  }

  it.each(databases.eachSupportedId())(
    'copies recordings to S3 and Cloud Storage, with %p',
    async databaseId => {
      const { exports, filesIn, startExporter, until } = await setup({
        databaseId,
      });
      await exports.add([
        item(),
        item({ eventId: 'event-2', target: GOOGLE }),
        // The same event again.
        item({ target: GOOGLE }),
      ]);
      startExporter();
      const done = await until('done');
      expect(done.files).toEqual([
        {
          key: expect.stringMatching(new RegExp(`^${KEY}[0-9a-f]{8}\\.mp4$`)),
          size: 300,
          isPartial: false,
          end: '2026-12-01T17:08:31.500Z',
        },
      ]);
      await until('done', undefined, 'event-2');
      expect(await filesIn(AWS)).toHaveLength(1);
      expect(await filesIn(GOOGLE)).toHaveLength(1);
      expect(await exports.claim()).toBeUndefined();
    },
  );

  it('makes several files of a long recording', async () => {
    const { exports, openRecording, startExporter, until } = await setup();
    await exports.add([item({ minutes: 31 })]);
    startExporter();
    const { files } = await until('done');
    expect(files.map(({ key }) => key.slice(0, KEY.length))).toEqual([
      'ring/door/2026/12/01/170801Z-motion-',
      'ring/door/2026/12/01/171821Z-motion-',
      'ring/door/2026/12/01/172841Z-motion-',
    ]);
    const parts = openRecording.mock.calls.map(([{ start, end }]) => [
      start.toISOString(),
      end.toISOString(),
    ]);
    expect(parts[0][0]).toBe(START.toISOString());
    expect(parts[1][0]).toBe(parts[0][1]);
    expect(parts[2][1]).toBe('2026-12-01T17:39:01.500Z');
  });

  it('makes shorter files if one is too large, up to a limit', async () => {
    const { exports, filesIn, startExporter, until } = await setup({
      maxUploadBytes: 1000,
      bytesPerSecond: 50,
    });
    await exports.add([item({ minutes: 1 })]);
    const exporter = startExporter();
    const { files } = await until('done');
    expect(files.length).toBeGreaterThan(2);
    expect(files.reduce((sum, { size }) => sum + size, 0)).toBe(3000);
    expect(await filesIn(AWS)).toHaveLength(files.length);
    expect(files.at(-1)!.end).toBe('2026-12-01T17:09:01.500Z');
    await exporter.stop();

    const tooMuch = await setup({ maxUploadBytes: 10, bytesPerSecond: 50 });
    await tooMuch.exports.add([item()]);
    tooMuch.startExporter();
    expect((await tooMuch.until('failed')).error).toMatch(/too large/);
    expect(await tooMuch.filesIn(AWS)).toEqual([]);
  });

  it('goes on after a restart, without a second file', async () => {
    const { exports, filesIn, openRecording, startExporter, until } =
      await setup();
    await exports.add([item({ minutes: 31 })]);
    const normal = openRecording.getMockImplementation()!;
    let isWaiting!: () => void;
    const waiting = new Promise<void>(resolve => {
      isWaiting = resolve;
    });
    openRecording.mockImplementation(async request => {
      if (openRecording.mock.calls.length < 2) {
        return normal(request);
      }
      const stream = new Readable({ read() {} });
      stream.push('half of it');
      isWaiting();
      return { stream, isPartial: false };
    });
    const first = startExporter();
    await waiting;
    await first.stop();
    expect(await filesIn(AWS)).toHaveLength(1);
    const [stopped] = await exports.listByEvents(['event-1']);
    expect(stopped).toMatchObject({ status: 'queued' });
    expect(stopped.files).toHaveLength(1);

    openRecording.mockClear();
    openRecording.mockImplementation(normal);
    startExporter();
    expect((await until('done')).files).toHaveLength(3);
    expect(openRecording).toHaveBeenCalledTimes(2);
    expect(await filesIn(AWS)).toHaveLength(3);
  });

  it('takes over from a backend that is gone, and knows its file', async () => {
    const { exports, filesIn, knex, openRecording, startExporter, until } =
      await setup();
    await exports.add([item()]);
    const exporter = startExporter();
    await until('done');
    await exporter.stop();
    // As if it was gone after writing the file, and before saying so.
    const minutesAgo = new Date(Date.now() - 1000);
    await knex('ring_exports').update({
      status: 'running',
      files: '[]',
      next_at: minutesAgo,
    });
    const [old] = await exports.listByEvents(['event-1']);
    openRecording.mockClear();
    startExporter();
    expect((await until('done')).files).toEqual([
      expect.objectContaining({ size: 300, end: '2026-12-01T17:08:31.500Z' }),
    ]);
    expect(openRecording).not.toHaveBeenCalled();
    expect(await filesIn(AWS)).toHaveLength(1);
    // The old one can't change it any more.
    expect(await exports.update(old, { status: 'failed' })).toBe(false);
  });

  it('never replaces the file of someone else', async () => {
    const { exports, startExporter, storage, until } = await setup();
    await exports.add([item()]);
    const exporter = startExporter();
    const { files, id } = await until('done');
    const [{ key }] = files;
    const bucket = await storage.connect(AWS);
    await bucket.delete(key);
    await bucket.put(key, Buffer.from('mine'), { contentType: 'text/plain' });
    await exports.restart((await exports.get(id))!, item());
    exporter.look();
    expect((await until('failed')).error).toMatch(/already is another file/);
    expect((await bucket.download(key)).toString()).toBe('mine');
  });

  describe('to a file system', () => {
    let folder: string;
    beforeEach(async () => {
      folder = await mkdtemp(join(tmpdir(), 'ring-export-'));
      await writeFile(join(folder, '.keep'), 'x');
    });
    afterEach(() => rm(folder, { recursive: true, force: true }));
    const filesThere = async () =>
      (await readdir(folder, { recursive: true, withFileTypes: true }))
        .filter(entry => entry.isFile() && entry.name !== '.keep')
        .map(({ name }) => name)
        .sort();

    it('copies them, also longer than maxUploadBytes allows', async () => {
      const { exports, startExporter, until } = await setup({
        folder,
        maxUploadBytes: 10,
      });
      await exports.add([item({ target: NAS, minutes: 31 })]);
      startExporter();
      const { files } = await until('done');
      expect(files).toHaveLength(3);
      expect(files[0]).toEqual({
        key: expect.stringMatching(new RegExp(`^${KEY}[0-9a-f]{8}\\.mp4$`)),
        size: 6200,
        isPartial: false,
        end: '2026-12-01T17:18:21.500Z',
      });
      expect(await filesThere()).toEqual(
        files.map(({ key }) => key.split('/').pop()),
      );
    });

    it('goes on after a stop during a file, or just after it', async () => {
      const { exports, knex, openRecording, startExporter, until } =
        await setup({ folder });
      await exports.add([item({ target: NAS })]);
      const normal = openRecording.getMockImplementation()!;
      const half = new Readable({ read() {} });
      half.push('half of it');
      openRecording.mockResolvedValueOnce({ stream: half, isPartial: false });
      const first = startExporter();
      for (let i = 0; i < 200; i++) {
        const [now] = await exports.listByEvents(['event-1']);
        if (now.files.length) {
          break;
        }
        await new Promise(done => setTimeout(done, 5));
      }
      const [during] = await exports.listByEvents(['event-1']);
      expect(during.files).toEqual([
        expect.objectContaining({ isPending: true }),
      ]);
      await first.stop();
      expect(await filesThere()).toEqual([]);

      openRecording.mockImplementation(normal);
      const second = startExporter();
      const done = await until('done');
      expect(done.files).toEqual([expect.objectContaining({ size: 300 })]);
      expect(done.files[0]).not.toHaveProperty('isPending');
      await second.stop();

      // As if it was gone after writing the file, and before saying so.
      await knex('ring_exports').update({
        status: 'running',
        files: JSON.stringify([{ ...done.files[0], size: 0, isPending: true }]),
        next_at: new Date(Date.now() - 1000),
      });
      openRecording.mockClear();
      startExporter();
      expect((await until('done')).files).toEqual(done.files);
      expect(openRecording).not.toHaveBeenCalled();
      expect(await filesThere()).toHaveLength(1);
    });

    it('never replaces a file that it did not write', async () => {
      const { exports, startExporter, storage, until } = await setup({
        folder,
      });
      const nas = storage.openFilesystem(MOUNTS)!;
      const put = (key: string) =>
        nas.put(key, Buffer.from('mine'), { contentType: 'text/plain' });
      await exports.add([item({ target: NAS })]);
      const exporter = startExporter();
      const [{ key }] = (await until('done')).files;
      const again = async () => {
        const [old] = await exports.listByEvents(['event-1']);
        await exports.restart(old, item({ target: NAS }));
        exporter.look();
        expect((await until('failed')).error).toMatch(
          /already is another file/,
        );
        expect((await nas.head(key))!.size).toBe(4);
      };
      await rm(join(folder, key));
      await put(key);
      await again();
      await again();

      // One that comes just before the export writes its own.
      await rm(join(folder, key));
      const realPut = nas.put.bind(nas);
      jest.spyOn(nas, 'put').mockImplementationOnce(async (...args) => {
        await realPut(key, Buffer.from('mine'), { contentType: 'text/plain' });
        return realPut(...args);
      });
      await again();
      await again();
    });

    it('waits while it is not mounted, and fails if it never is', async () => {
      const { exports, startExporter, until } = await setup({ folder });
      await rm(join(folder, '.keep'));
      await exports.add([item({ target: NAS })]);
      const exporter = startExporter();
      const waiting = await (async () => {
        for (;;) {
          const [now] = await exports.listByEvents(['event-1']);
          if (now.error) {
            return now;
          }
          await new Promise(done => setTimeout(done, 1));
        }
      })();
      expect(waiting.error).toMatch(/may not be mounted/);
      await writeFile(join(folder, '.keep'), 'x');
      await until('done', exporter);

      await exports.add([
        item({
          eventId: 'elsewhere',
          target: { filesystem: [{ ...MOUNTS[0], path: '/etc' }] },
        }),
      ]);
      exporter.look();
      expect((await until('failed', exporter, 'elsewhere')).error).toBe(
        'Backstage does not mount this file system',
      );
    });
  });

  it('waits until Ring has the recording', async () => {
    const { exports, openRecording, startExporter, until } = await setup();
    openRecording
      .mockRejectedValueOnce(new RingNotReadyError('not done'))
      .mockRejectedValueOnce(new ServiceUnavailableError('down'));
    await exports.add([item()]);
    const exporter = startExporter();
    const done = await until('done', exporter);
    expect(done.error).toBeUndefined();
    expect(openRecording).toHaveBeenCalledTimes(3);
  });

  it('keeps nothing of a recording that breaks off', async () => {
    const { exports, filesIn, openRecording, startExporter, until } =
      await setup();
    for (const target of [AWS, GOOGLE]) {
      const eventId = target.vendor;
      openRecording.mockImplementationOnce(async () => ({
        stream: Readable.from(
          (async function* read() {
            yield Buffer.from('half');
            throw new ServiceUnavailableError('the recording stopped coming');
          })(),
        ),
        isPartial: false,
      }));
      await exports.add([item({ target, eventId })]);
      const exporter = startExporter();
      const [file] = (await until('done', exporter, eventId)).files;
      expect(file.size).toBe(300);
      expect(await filesIn(target)).toEqual([{ key: file.key, size: 300 }]);
      await exporter.stop();
    }
  });

  it('says what is wrong, and does the others', async () => {
    const { exports, openRecording, startExporter, until } = await setup();
    const normal = openRecording.getMockImplementation()!;
    openRecording.mockImplementation(async request => {
      if (request.deviceId === 'missing') {
        throw new NotFoundError('Ring has no recording of this time');
      }
      if (request.deviceId === 'expired') {
        throw new RingLinkError('expired');
      }
      return { ...(await normal(request)), isPartial: true };
    });
    await exports.add([
      item({ eventId: 'a', deviceId: 'missing' }),
      item({ eventId: 'b', deviceId: 'expired' }),
      item({ eventId: 'c' }),
    ]);
    startExporter();
    expect((await until('failed', undefined, 'a')).error).toBe(
      'Ring has no recording of this time',
    );
    expect((await until('failed', undefined, 'b')).error).toMatch(/Link the/);
    const { files } = await until('done', undefined, 'c');
    expect(files[0].isPartial).toBe(true);
  });

  it('gives up after a while, and hides what a bucket says', async () => {
    const { exports, startExporter, storage, until } = await setup();
    const broken = (error: object): StorageService => ({
      ...storage,
      connect: async target => {
        const bucket = await storage.connect(target);
        return new Proxy(bucket, {
          get: (real, name) => {
            if (name === 'put') {
              return async () => {
                throw Object.assign(new Error('arn:aws:secret'), error);
              };
            }
            const value = Reflect.get(real, name);
            return typeof value === 'function' ? value.bind(real) : value;
          },
        }) as StorageBucket;
      },
    });
    await exports.add([item({ eventId: 'a' })]);
    const denied = startExporter(broken({ name: 'AccessDenied' }));
    expect((await until('failed', undefined, 'a')).error).toMatch(
      /may not write to this bucket/,
    );
    await denied.stop();

    await exports.add([item({ eventId: 'b' })]);
    const down = startExporter(broken({}));
    const failed = await until('failed', down, 'b');
    expect(failed).toMatchObject({
      attempts: 10,
      error: 'The storage cannot be used right now',
    });
  });
});
