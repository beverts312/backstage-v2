/**
 * How Kasa devices encode what they send. It hides nothing: the first byte is
 * combined with a fixed number, and each other byte with the one before it.
 */
const FIRST_KEY = 171;

/** More than any device sends, so that it can't use up the memory. */
export const MAX_MESSAGE_BYTES = 256 * 1024;

export function encodeMessage(text: string): Buffer {
  const message = Buffer.from(text);
  let key = FIRST_KEY;
  const body = message.map(byte => (key ^= byte));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length);
  return Buffer.concat([length, body]);
}

function decode(body: Buffer): string {
  let key = FIRST_KEY;
  return Buffer.from(
    body.map(byte => {
      const plain = key ^ byte;
      key = byte;
      return plain;
    }),
  ).toString();
}

/** Puts messages together again, as they can arrive in pieces. */
export class MessageReader {
  private received = Buffer.alloc(0);

  /** The messages that are now complete. Throws if one is too long. */
  push(data: Buffer): string[] {
    this.received = Buffer.concat([this.received, data]);
    const messages = [];
    while (this.received.length >= 4) {
      const end = 4 + this.received.readUInt32BE(0);
      if (end > MAX_MESSAGE_BYTES) {
        throw new Error('it is not a Kasa device');
      }
      if (this.received.length < end) {
        break;
      }
      messages.push(decode(this.received.subarray(4, end)));
      this.received = this.received.subarray(end);
    }
    return messages;
  }
}
