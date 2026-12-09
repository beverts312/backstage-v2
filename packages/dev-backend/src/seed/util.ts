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

/** Retries `ready` every half second for up to a minute. */
export async function waitFor(what: string, ready: () => Promise<boolean>) {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      if (await ready()) {
        return;
      }
    } catch {
      // Not listening yet.
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for ${what}`);
}
