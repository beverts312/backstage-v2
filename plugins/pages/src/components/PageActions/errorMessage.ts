import { ResponseError } from '@backstage/errors';

/** The reason an API call failed, as the backend put it when it said. */
export function errorMessage(error: Error): string {
  if (error instanceof ResponseError) {
    return error.body.error.message || error.message;
  }
  return error.message;
}
