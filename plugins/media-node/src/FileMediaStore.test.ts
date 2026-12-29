import { execFileSync } from 'child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { FileMediaStore } from './FileMediaStore';

const text = { contentType: 'text/plain' };
const unavailable = { name: 'ServiceUnavailableError' };

describe('FileMediaStore', () => {
  let dir: string;
  let root: string;
  let store: FileMediaStore;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'media-store-'));
    root = join(dir, 'root');
    mkdirSync(join(root, 'real'), { recursive: true });
    mkdirSync(join(dir, 'root-outside'));
    writeFileSync(join(root, 'real', 'clip'), 'inside');
    writeFileSync(join(dir, 'root-outside', 'secret'), 'secret');
    store = new FileMediaStore('nas', root);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('ignores symlinks, wherever they go', async () => {
    symlinkSync(join(dir, 'root-outside'), join(root, 'out'));
    symlinkSync('../root-outside/secret', join(root, 'file'));
    symlinkSync('real', join(root, 'in'));
    symlinkSync('.', join(root, 'loop'));
    symlinkSync('nowhere', join(root, 'broken'));
    for (const path of [
      'out/secret',
      'file',
      'in/clip',
      'loop/real/clip',
      'broken',
    ]) {
      expect(await store.head(path)).toBeUndefined();
      await expect(store.read(path)).rejects.toMatchObject({
        name: 'NotFoundError',
      });
    }
    expect(await store.list({ folder: 'out' })).toEqual({
      files: [],
      folders: [],
    });
    const { files } = await store.list({ recursive: true });
    expect(files.map(f => f.path)).toEqual(['real/clip']);
    expect((await store.list()).folders).toEqual(['real']);
  });

  it('writes nothing through a symlink', async () => {
    symlinkSync(join(dir, 'root-outside'), join(root, 'out'));
    symlinkSync('../root-outside/secret', join(root, 'file'));
    for (const path of ['out/secret', 'out/new', 'out/a/b']) {
      await expect(
        store.put(path, Buffer.from('x'), text),
      ).rejects.toMatchObject({ name: 'InputError' });
    }
    // This replaces the symlink, and not the file that it is to.
    await store.put('file', Buffer.from('new'), text);
    expect(readFileSync(join(root, 'file'), 'utf8')).toBe('new');
    expect(readdirSync(join(dir, 'root-outside'))).toEqual(['secret']);
    expect(readFileSync(join(dir, 'root-outside', 'secret'), 'utf8')).toBe(
      'secret',
    );
  });

  it('can have a symlink as its root', async () => {
    symlinkSync(root, join(dir, 'link'));
    const linked = new FileMediaStore('nas', join(dir, 'link'));
    expect(await linked.head('real/clip')).toMatchObject({ size: 6 });
  });

  it.each([
    ['is missing', () => rmSync(root, { recursive: true })],
    [
      'is empty, as when nothing is mounted',
      () => rmSync(join(root, 'real'), { recursive: true }),
    ],
    [
      'is a file',
      () => {
        rmSync(root, { recursive: true });
        writeFileSync(root, 'x');
      },
    ],
  ])('fails, and does not look empty, if its root %s', async (_, unmount) => {
    unmount();
    await expect(store.list()).rejects.toMatchObject(unavailable);
    await expect(
      store.list({ recursive: true, folder: 'real' }),
    ).rejects.toMatchObject(unavailable);
    await expect(store.head('real/clip')).rejects.toMatchObject(unavailable);
    await expect(store.read('real/clip')).rejects.toMatchObject(unavailable);
    await expect(
      store.put('a/b', Buffer.from('x'), text),
    ).rejects.toMatchObject(unavailable);
    expect(existsSync(join(root, 'a'))).toBe(false);
  });

  it('fails if its root goes away during a list', async () => {
    const find = (store as any).find;
    (store as any).find = async (path: string) => {
      const found = await find.call(store, path);
      renameSync(root, join(dir, 'gone'));
      mkdirSync(root);
      writeFileSync(join(root, 'another-disk'), 'x');
      return found;
    };
    await expect(store.list({ folder: 'real' })).rejects.toMatchObject(
      unavailable,
    );
  });

  it('works again after its root comes back', async () => {
    renameSync(root, join(dir, 'gone'));
    await expect(store.list()).rejects.toMatchObject(unavailable);
    renameSync(join(dir, 'gone'), root);
    expect((await store.list()).folders).toEqual(['real']);
  });

  it('does not say where the root is', async () => {
    rmSync(root, { recursive: true });
    const error = await store.list().catch(e => e);
    expect(error.message).toBe('Media store nas is not available: ENOENT');
  });

  it('leaves out what is not a file, or cannot be read by its name', async () => {
    execFileSync('mkfifo', [join(root, 'pipe')]);
    writeFileSync(join(root, 'back\\slash'), 'x');
    writeFileSync(join(root, '.1.media-store-tmp'), 'x');
    expect(await store.list()).toMatchObject({ files: [], folders: ['real'] });
    expect(await store.head('pipe')).toBeUndefined();
    await expect(store.read('pipe')).rejects.toMatchObject({
      name: 'NotFoundError',
    });
  });

  it('does not replace a folder with a file, or a file with a folder', async () => {
    for (const path of ['real', 'real/clip/a']) {
      await expect(
        store.put(path, Buffer.from('x'), text),
      ).rejects.toMatchObject({ name: 'InputError' });
    }
    expect(readFileSync(join(root, 'real', 'clip'), 'utf8')).toBe('inside');
  });

  it('reads the file it opened, also if it is replaced meanwhile', async () => {
    const stream = await store.read('real/clip');
    await store.put('real/clip', Buffer.from('a longer text'), text);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(chunk as Buffer);
    }
    expect(Buffer.concat(chunks).toString()).toBe('inside');
  });
});
