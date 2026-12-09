import { lookup as dnsLookup } from 'node:dns';
import { isIP } from 'node:net';
import { InputError } from '@backstage/errors';
import ipaddr from 'ipaddr.js';
import { Agent, fetch } from 'undici';

export interface FeedFetcherOptions {
  /** Lets feeds resolve to loopback and private addresses. Dev and tests only. */
  allowPrivateNetworks?: boolean;
  /** The most bytes read from a response. Default 2 MiB. */
  maxBytes?: number;
  /** The time allowed for the whole fetch, redirects included. Default 10s. */
  timeoutMs?: number;
  /** The most redirects followed. Default 3. */
  maxRedirects?: number;
}

export type FeedFetcher = (url: string) => Promise<string>;

/** True for an address on the public internet. */
export function isPublicAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) {
    return false;
  }
  let parsed = ipaddr.parse(address);
  if (
    parsed.kind() === 'ipv6' &&
    (parsed as ipaddr.IPv6).isIPv4MappedAddress()
  ) {
    parsed = (parsed as ipaddr.IPv6).toIPv4Address();
  }
  return parsed.range() === 'unicast';
}

const ACCEPTED_TYPES = ['xml', 'rss', 'atom', 'text/plain', 'octet-stream'];

function acceptsContentType(contentType: string | null): boolean {
  if (!contentType) {
    return true;
  }
  const type = contentType.toLowerCase();
  return ACCEPTED_TYPES.some(accepted => type.includes(accepted));
}

/**
 * Creates a function that downloads a feed document. Requests to loopback,
 * private and link-local addresses are refused unless allowPrivateNetworks is
 * set. Addresses are checked when the socket connects, so a DNS answer that
 * changes between a check and the request cannot get around it, and every
 * redirect is checked again.
 */
export function createFeedFetcher(
  options: FeedFetcherOptions = {},
): FeedFetcher {
  const {
    allowPrivateNetworks = false,
    maxBytes = 2 * 1024 * 1024,
    timeoutMs = 10_000,
    maxRedirects = 3,
  } = options;

  const agent = new Agent({
    connect: {
      lookup: (hostname, lookupOptions, callback) => {
        dnsLookup(hostname, { ...lookupOptions, all: true }, (error, found) => {
          if (error) {
            callback(error, '', 0);
            return;
          }
          const addresses = found as unknown as Array<{
            address: string;
            family: number;
          }>;
          if (
            !allowPrivateNetworks &&
            addresses.some(({ address }) => !isPublicAddress(address))
          ) {
            callback(
              new InputError(`${hostname} resolves to a non-public address`),
              '',
              0,
            );
            return;
          }
          if (lookupOptions.all) {
            (callback as unknown as (e: null, a: typeof addresses) => void)(
              null,
              addresses,
            );
          } else {
            callback(null, addresses[0].address, addresses[0].family);
          }
        });
      },
    },
  });

  /** Checks a URL before connecting, including hosts given as an IP. */
  function assertAllowedUrl(url: URL) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new InputError(`Unsupported protocol ${url.protocol}`);
    }
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (!allowPrivateNetworks && isIP(host) && !isPublicAddress(host)) {
      throw new InputError(`${host} is a non-public address`);
    }
  }

  async function readCapped(body: ReadableStream<Uint8Array>): Promise<string> {
    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(`Feed is larger than ${maxBytes} bytes`);
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  return async function fetchFeed(startUrl: string): Promise<string> {
    const signal = AbortSignal.timeout(timeoutMs);
    let url = new URL(startUrl);

    for (let redirects = 0; ; redirects++) {
      assertAllowedUrl(url);
      const response = await fetch(url, {
        dispatcher: agent,
        redirect: 'manual',
        signal,
        headers: {
          accept:
            'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.1',
          'user-agent': 'backstage-plugin-rss',
        },
      });

      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel();
        if (redirects >= maxRedirects) {
          throw new Error(`Too many redirects (more than ${maxRedirects})`);
        }
        url = new URL(location, url);
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`Feed responded with HTTP ${response.status}`);
      }
      if (!acceptsContentType(response.headers.get('content-type'))) {
        await response.body?.cancel();
        throw new Error(
          `Unexpected content type ${response.headers.get('content-type')}`,
        );
      }
      const length = Number(response.headers.get('content-length'));
      if (length > maxBytes) {
        await response.body?.cancel();
        throw new Error(`Feed is larger than ${maxBytes} bytes`);
      }
      if (!response.body) {
        return '';
      }
      return readCapped(response.body as ReadableStream<Uint8Array>);
    }
  };
}
