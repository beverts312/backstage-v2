import {
  MEDIA_FILE_ROLES,
  MediaAssetType,
  MediaFile,
  MediaFileRole,
} from '@beverts312/backstage-plugin-media-common';
import { MediaFileInfo } from '@beverts312/backstage-plugin-media-node';
import { IngestLayout } from './config';

/** The formats to look for, by the extension of a file. */
const MIME_TYPES: Record<string, string> = {
  avi: 'video/x-msvideo',
  m2ts: 'video/mp2t',
  m4v: 'video/mp4',
  mkv: 'video/x-matroska',
  mov: 'video/quicktime',
  mp4: 'video/mp4',
  mpeg: 'video/mpeg',
  mpg: 'video/mpeg',
  mts: 'video/mp2t',
  // Officially application/mxf, which doesn't say that it is a video.
  mxf: 'video/mxf',
  webm: 'video/webm',
  aac: 'audio/aac',
  aif: 'audio/aiff',
  aiff: 'audio/aiff',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  oga: 'audio/ogg',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  avif: 'image/avif',
  bmp: 'image/bmp',
  dng: 'image/x-adobe-dng',
  gif: 'image/gif',
  heic: 'image/heic',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  webp: 'image/webp',
  vtt: 'text/vtt',
};

/** What says the role of a file in its name, or that of its folder. */
const ROLE_WORDS = new Map<string, MediaFileRole>([
  ...['original', 'originals', 'master', 'masters'].map(
    word => [word, 'original'] as const,
  ),
  ...['mezzanine', 'mezzanines', 'mezz'].map(
    word => [word, 'mezzanine'] as const,
  ),
  ...['proxy', 'proxies', 'preview', 'previews'].map(
    word => [word, 'proxy'] as const,
  ),
  ...[
    'thumbnail',
    'thumbnails',
    'thumb',
    'thumbs',
    'poster',
    'posters',
    'cover',
    'covers',
  ].map(word => [word, 'thumbnail'] as const),
  ...['captions', 'subtitles', 'subs'].map(word => [word, 'captions'] as const),
]);

/** Files that may be one asset, and the YAML beside them that describes it. */
export interface AssetGroup {
  /** Tells groups apart, and stays the same between scans. */
  key: string;
  /** What people call it: the name of its folder, or the start of the file names. */
  title: string;
  /** The folder that it is in. Empty for the root of the store. */
  folder: string;
  sidecar?: MediaFileInfo;
  /** The files that were found, besides the sidecar. */
  found: MediaFileInfo[];
  /** Undefined if there is nothing to play or show. */
  type?: MediaAssetType;
  files: MediaFile[];
}

interface Candidate {
  info: MediaFileInfo;
  name: string;
  mimeType: string;
  role?: MediaFileRole;
  label?: string;
}

/** Of the system, or of tools such as those of a NAS. */
const isHidden = (part: string) => /^[.@]|^#recycle$/i.test(part);

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** Whether a file of this format can have a role. Avoids a song called `cover`. */
function canBe(role: MediaFileRole, mimeType: string): boolean {
  if (role === 'thumbnail') {
    return mimeType.startsWith('image/');
  }
  return (role === 'captions') === mimeType.startsWith('text/');
}

/** The role and label that part of a name says, such as `proxy` or `proxy-720p`. */
function readRoleWord(part: string) {
  const [, word, label] = part.match(/^([a-z]+)(?:[-_ ](.+))?$/i) ?? [];
  const role = word && ROLE_WORDS.get(word.toLowerCase());
  return role ? { role, label } : undefined;
}

/**
 * Reads a name such as `beach.proxy.720p.mp4`, without the extension. The base is
 * what comes before the role, or everything if there is none.
 */
function readName(
  stem: string,
  mimeType: string,
  needsBase: boolean,
): { base: string; role?: MediaFileRole; label?: string } {
  const parts = stem.split('.');
  for (let i = parts.length - 1; i >= (needsBase ? 1 : 0); i--) {
    const word = readRoleWord(parts[i]);
    if (word && canBe(word.role, mimeType)) {
      const label = [word.label, ...parts.slice(i + 1)]
        .filter(Boolean)
        .join(' ');
      return {
        base: parts.slice(0, i).join('.'),
        role: word.role,
        ...(label && { label }),
      };
    }
  }
  return { base: stem };
}

/** Decides what each file of a group is for. */
function toMediaFiles(
  candidates: Candidate[],
  store: string,
): Pick<AssetGroup, 'type' | 'files'> {
  const is = (type: string) => (c: Candidate) =>
    c.mimeType.startsWith(`${type}/`);
  const main = candidates.filter(
    c => c.role !== 'thumbnail' && c.role !== 'captions' && !is('text')(c),
  );
  const type = (['video', 'audio', 'image'] as const).find(t =>
    main.some(is(t)),
  );
  if (!type) {
    return { files: [] };
  }
  const unnamed = main.filter(c => !c.role);
  const originals = unnamed.filter(is(type));
  const stills = type === 'image' ? [] : unnamed.filter(is('image'));
  const hasThumbnail = candidates.some(c => c.role === 'thumbnail');

  const files = candidates.map((candidate): MediaFile => {
    const { info, name, mimeType } = candidate;
    let { role, label } = candidate;
    if (is('text')(candidate)) {
      role = 'captions';
    } else if (!role && originals.includes(candidate)) {
      role = 'original';
      label = originals.length > 1 ? name : undefined;
    } else if (!role && stills.length === 1 && !hasThumbnail) {
      // Such as the picture beside a video with the same name.
      role = stills[0] === candidate ? 'thumbnail' : undefined;
    }
    // Such as a picture called `original` beside a video.
    if (
      !role ||
      (!['thumbnail', 'captions'].includes(role) && !is(type)(candidate))
    ) {
      role = 'other';
      label = name;
    }
    return {
      role,
      ...(label && { label }),
      store,
      path: info.path,
      mimeType,
      size: info.size,
    };
  });
  const order = (file: MediaFile) => MEDIA_FILE_ROLES.indexOf(file.role);
  return {
    type,
    files: files.sort(
      (a, b) => order(a) - order(b) || (a.path < b.path ? -1 : 1),
    ),
  };
}

/**
 * Puts the files of a store together into assets.
 *
 * - `folder`: the files in a folder are one asset, named after it.
 * - `flat`: the files in a folder whose names start the same are one asset.
 *
 * In both, a folder that is named after a role, such as `proxies`, counts as part of
 * the folder that it is in.
 */
export function groupFiles(
  infos: MediaFileInfo[],
  options: { layout: IngestLayout; root: string; store: string },
): AssetGroup[] {
  const { layout, root, store } = options;
  const flat = layout === 'flat';
  const groups = new Map<
    string,
    Pick<AssetGroup, 'title' | 'folder' | 'sidecar'> & {
      candidates: Candidate[];
    }
  >();
  const groupOf = (folder: string, base: string) => {
    const key = flat && folder ? `${folder}/${base}` : base || folder;
    let group = groups.get(key);
    if (!group) {
      group = { title: flat ? base : nameOf(folder), folder, candidates: [] };
      groups.set(key, group);
    }
    return group;
  };
  /** `beach.en.vtt` goes with `beach.mov`, but `my.day.vtt` with `my.day.mov`. */
  const captions: Array<{
    folder: string;
    stem: string;
    candidate: Candidate;
  }> = [];

  for (const info of infos) {
    const inside = root ? info.path.slice(root.length + 1) : info.path;
    const parts = inside.split('/');
    if (parts.some(isHidden)) {
      continue;
    }
    const name = parts.pop()!;
    let folderRole: MediaFileRole | undefined;
    while (parts.length && ROLE_WORDS.has(parts.at(-1)!.toLowerCase())) {
      folderRole ??= ROLE_WORDS.get(parts.at(-1)!.toLowerCase());
      parts.pop();
    }
    // In the folder layout, a file outside any folder is no asset.
    if (!flat && !parts.length) {
      continue;
    }
    const folder = [root, ...parts].filter(Boolean).join('/');

    const sidecar = name.match(/^(?:(.+)\.)?asset\.ya?ml$/i);
    if (sidecar) {
      const base = sidecar[1] ?? '';
      if (flat === Boolean(base) && !folderRole) {
        groupOf(folder, base).sidecar ??= info;
      }
      continue;
    }
    const dot = name.lastIndexOf('.');
    const mimeType = MIME_TYPES[name.slice(dot + 1).toLowerCase()];
    if (dot < 1 || !mimeType) {
      continue;
    }
    const stem = name.slice(0, dot);
    const read = readName(stem, mimeType, flat);
    const role =
      read.role ??
      (folderRole && canBe(folderRole, mimeType) ? folderRole : undefined);
    const candidate: Candidate = {
      info,
      name,
      mimeType,
      ...(role && { role }),
      ...(read.label && { label: read.label }),
    };
    if (mimeType === 'text/vtt' && !read.role) {
      captions.push({ folder, stem, candidate });
    } else {
      groupOf(folder, flat ? read.base : '').candidates.push(candidate);
    }
  }

  for (const { folder, stem, candidate } of captions) {
    if (!flat) {
      groupOf(folder, '').candidates.push({ ...candidate, label: stem });
      continue;
    }
    const key = (base: string) => (folder ? `${folder}/${base}` : base);
    const dot = stem.lastIndexOf('.');
    const base = dot > 0 && !groups.has(key(stem)) ? stem.slice(0, dot) : stem;
    // Without a file to go with, they are nothing.
    groups.get(key(base))?.candidates.push({
      ...candidate,
      ...(base !== stem && { label: stem.slice(dot + 1) }),
    });
  }

  return [...groups]
    .map(([key, { candidates, ...group }]) => ({
      key,
      ...group,
      found: candidates.map(({ info }) => info),
      ...toMediaFiles(candidates, store),
    }))
    .sort((a, b) => (a.key < b.key ? -1 : 1));
}
