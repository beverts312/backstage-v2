import { MediaFile } from '@beverts312/backstage-plugin-media-common';
import { posix } from 'path';

/**
 * Whether a type is an XML document, as SVG is. A browser that opens one by
 * itself runs the scripts in it.
 */
function isXml(mimeType: string): boolean {
  return mimeType.endsWith('xml');
}

/** Whether browsers may show a file, instead of only downloading it. */
export function canShow({ mimeType }: MediaFile): boolean {
  return /^(audio|image|video)\//.test(mimeType) || mimeType === 'text/vtt';
}

/**
 * Whether to stream a file, also if it is in a bucket. Thumbnails and captions are
 * small, and browsers can keep them; captions from another host would need CORS.
 * What could run scripts needs headers that a bucket doesn't send.
 */
export function mustStream(file: MediaFile): boolean {
  return (
    file.role === 'thumbnail' ||
    file.role === 'captions' ||
    isXml(file.mimeType)
  );
}

/** The name to download a file under: its own. */
export function fileNameOf(file: MediaFile): string {
  return posix.basename(file.path);
}

function attachment(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]|["%\\]/g, '_');
  const encoded = encodeURIComponent(name.toWellFormed()).replace(
    /['()*]/g,
    c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** The headers of a file that is streamed, besides those about its size. */
export function streamHeaders(
  file: MediaFile,
  download: boolean,
): Record<string, string> {
  return {
    'Content-Type': file.mimeType,
    'Accept-Ranges': 'bytes',
    // Browsers may keep it, but ask each time, so that access is checked. It
    // isn't compressed on the way, as that breaks ranges.
    'Cache-Control': 'private, no-cache, no-transform',
    'X-Content-Type-Options': 'nosniff',
    // The sandbox has no scripts, and no access to the user's cookies.
    'Content-Security-Policy':
      isXml(file.mimeType) || !canShow(file)
        ? "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox"
        : "frame-ancestors 'self'",
    ...(download
      ? { 'Content-Disposition': attachment(fileNameOf(file)) }
      : {}),
  };
}
