import { createHmac, timingSafeEqual } from 'node:crypto';

const isSame = (a: string, b: string) => {
  const [first, second] = [Buffer.from(a), Buffer.from(b)];
  return first.length === second.length && timingSafeEqual(first, second);
};

/** Whether Ring sent someone here for this account. */
export function isNonceOf(
  accountId: string,
  { nonce, time, hmacKey }: { nonce: string; time: string; hmacKey: string },
): boolean {
  const expected = createHmac('sha256', hmacKey)
    .update(`${time}:${accountId}`)
    .digest('base64url');
  return isSame(nonce, expected);
}

/** Whether Ring signed a webhook. Unlike a nonce, this is in hex. */
export function isSignatureOf(
  body: Buffer,
  { signature, hmacKey }: { signature: string; hmacKey: string },
): boolean {
  const expected = createHmac('sha256', hmacKey).update(body).digest('hex');
  return isSame(signature, `sha256=${expected}`);
}
