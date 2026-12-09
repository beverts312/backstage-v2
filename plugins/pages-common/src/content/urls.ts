const RELATIVE_BASE = 'http://relative.invalid';
const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const IMAGE_PROTOCOLS = new Set(['http:', 'https:']);

function protocolOf(value: string, base?: string): string | undefined {
  try {
    // URL parsing strips leading control characters and whitespace and
    // removes tabs/newlines, matching how browsers interpret href values.
    return new URL(value, base).protocol;
  } catch {
    return undefined;
  }
}

/**
 * Whether a link href is safe to render: http(s), mailto, or a relative URL.
 *
 * @public
 */
export function isSafeLinkHref(href: string): boolean {
  if (href.trim() === '') {
    return false;
  }
  const protocol = protocolOf(href, RELATIVE_BASE);
  return protocol !== undefined && LINK_PROTOCOLS.has(protocol);
}

/**
 * Whether an image src is safe to render: an absolute http(s) URL.
 *
 * @public
 */
export function isSafeImageSrc(src: string): boolean {
  const protocol = protocolOf(src);
  return protocol !== undefined && IMAGE_PROTOCOLS.has(protocol);
}
