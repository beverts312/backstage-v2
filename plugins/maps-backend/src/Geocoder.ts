import { Position } from '@beverts312/backstage-plugin-maps-common';
import { getPrecision } from './getPrecision';

const API_URL = 'https://geocode.googleapis.com/v4/geocode/address';
const TIMEOUT_MS = 10_000;

/** Looking up an address failed. The message never has the address, as it is logged. */
export class GeocodingError extends Error {
  /** @param affectsAll - Whether it would fail for every address, such as with a wrong key. */
  constructor(message: string, readonly affectsAll: boolean) {
    super(message);
    this.name = 'GeocodingError';
  }
}

/** Only codes such as `API_KEY_INVALID`. Google's messages could have the address. */
function getCodes(body: any): string {
  const details = Array.isArray(body?.error?.details) ? body.error.details : [];
  const codes = [body?.error?.status, ...details.map((d: any) => d?.reason)];
  return codes
    .filter(code => typeof code === 'string' && /^[A-Z_]+$/.test(code))
    .join(', ');
}

/** Finds addresses with Google's Geocoding API. */
export class Geocoder {
  /** @param apiUrl - Of a fake API. The default is Google's. */
  constructor(
    private readonly apiKey: string,
    private readonly apiUrl: string = API_URL,
  ) {
    const { protocol, hostname } = new URL(apiUrl);
    if (
      protocol !== 'https:' &&
      !['localhost', '127.0.0.1', '[::1]'].includes(hostname)
    ) {
      // The key and the addresses could be read on the way.
      throw new Error('maps.geocoding.apiUrl must start with https://');
    }
  }

  /**
   * @returns `undefined` if Google doesn't find it.
   * @throws GeocodingError
   */
  async find(address: string): Promise<Position | undefined> {
    let response: Response;
    let body: any;
    try {
      response = await fetch(
        `${this.apiUrl}?${new URLSearchParams({ addressQuery: address })}`,
        {
          headers: {
            'X-Goog-Api-Key': this.apiKey,
            // Only what is needed. The rest may not be kept.
            'X-Goog-FieldMask': 'results.location,results.types',
          },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      body = await response.json().catch(() => undefined);
    } catch (error) {
      throw new GeocodingError(
        `Could not reach Google: ${(error as Error).name}`,
        true,
      );
    }
    if (!response.ok) {
      const codes = getCodes(body);
      throw new GeocodingError(
        `Google answered ${response.status}${codes && ` (${codes})`}`,
        // A wrong key is also a 400, like an address that it can't read.
        [401, 403, 429].includes(response.status) || codes.includes('API_KEY'),
      );
    }
    if (typeof body !== 'object' || body === null) {
      throw new GeocodingError('Google answered without JSON', false);
    }
    const [result] = body.results ?? [];
    if (!result) {
      return undefined;
    }
    // Zeros are left out of Google's JSON.
    const { latitude = 0, longitude = 0 } = result.location ?? {};
    if (!result.location) {
      throw new GeocodingError('Google answered without a location', false);
    }
    return { latitude, longitude, precision: getPrecision(result.types ?? []) };
  }
}
