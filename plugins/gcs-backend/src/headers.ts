import { GcsObjectInfo } from '@beverts312/backstage-plugin-gcs-node';
import path from 'path';

const BY_EXTENSION: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
};

// Types a browser runs code from, so they get a CSP sandbox.
const ACTIVE_TYPES = ['text/html', 'application/xhtml+xml', 'image/svg+xml'];

/** The stored content type, or one from the extension if none was set. */
export function contentTypeOf(info: GcsObjectInfo, key: string): string {
  const stored = info.contentType.trim();
  if (stored && stored.toLowerCase() !== 'application/octet-stream') {
    return stored;
  }
  return (
    BY_EXTENSION[path.extname(key).toLowerCase()] ??
    (stored || 'application/octet-stream')
  );
}

/** The Content-Security-Policy for an object of this type. */
export function contentSecurityPolicy(options: {
  contentType: string;
  frameAncestors: string[];
  sandboxActiveContent: boolean;
}): string {
  const parts = [`frame-ancestors ${options.frameAncestors.join(' ')}`];
  const type = options.contentType.split(';')[0].trim().toLowerCase();
  if (options.sandboxActiveContent && ACTIVE_TYPES.includes(type)) {
    // No allow-same-origin: the page cannot reach the user's cookie or tokens.
    parts.push('sandbox allow-scripts allow-popups allow-forms');
  }
  return parts.join('; ');
}

/** A Content-Disposition that downloads the object under its file name. */
export function attachmentDisposition(key: string): string {
  const name = path.posix.basename(key);
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(
    name,
  ).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
}
