import { MediaFileRole } from '@beverts312/backstage-plugin-media-common';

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

/** The role of the files in a folder with this name, such as `proxies`. @public */
export function getMediaFolderRole(name: string): MediaFileRole | undefined {
  return ROLE_WORDS.get(name.toLowerCase());
}

/** Whether a file of this format can have a role. Avoids a song called `cover`. @public */
export function canHaveMediaRole(
  role: MediaFileRole,
  mimeType: string,
): boolean {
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
 *
 * @public
 */
export function readMediaFileName(
  stem: string,
  mimeType: string,
  needsBase: boolean,
): { base: string; role?: MediaFileRole; label?: string } {
  const parts = stem.split('.');
  for (let i = parts.length - 1; i >= (needsBase ? 1 : 0); i--) {
    const word = readRoleWord(parts[i]);
    if (word && canHaveMediaRole(word.role, mimeType)) {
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
