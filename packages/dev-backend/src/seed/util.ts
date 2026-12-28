import { ResponseError } from '@backstage/errors';

/** The JSON body of a successful response; throws for an error response. */
export async function json<T>(response: {
  ok: boolean;
  json(): Promise<T>;
}): Promise<T> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as Response);
  }
  return response.json();
}

/**
 * Retries `ready` every half second for up to a minute, until it returns
 * something, and returns that.
 */
export async function waitFor<T>(
  what: string,
  ready: () => Promise<T | undefined | false>,
): Promise<T> {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      const result = await ready();
      if (result) {
        return result;
      }
    } catch {
      // Not listening yet.
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for ${what}`);
}
