import { TemporalPayload } from '@beverts312/backstage-plugin-temporal-common';

/** The most of one payload that is sent to the browser. */
export const MAX_PAYLOAD_BYTES = 256 * 1024;

/** A value as Temporal stores it. */
export interface RawPayload {
  metadata?: Record<string, Uint8Array> | null;
  data?: Uint8Array | null;
}

/** With Temporal's default data converter, everything but bytes is JSON. */
const JSON_ENCODINGS = ['json/plain', 'json/protobuf'];

export function toPayload({ metadata, data }: RawPayload): TemporalPayload {
  const encoding =
    Buffer.from(metadata?.encoding ?? []).toString() || 'unknown';
  const bytes = Buffer.from(data ?? []);
  const base = { encoding, sizeBytes: bytes.length };
  if (encoding === 'binary/null') {
    return { ...base, value: null };
  }
  if (!JSON_ENCODINGS.includes(encoding)) {
    return { ...base, omitted: 'not-json' };
  }
  if (bytes.length > MAX_PAYLOAD_BYTES) {
    return { ...base, omitted: 'too-large' };
  }
  try {
    return { ...base, value: JSON.parse(bytes.toString()) };
  } catch {
    return { ...base, omitted: 'not-json' };
  }
}

export function toPayloads(
  raw: { payloads?: RawPayload[] | null } | null | undefined,
): TemporalPayload[] {
  return (raw?.payloads ?? []).map(toPayload);
}
