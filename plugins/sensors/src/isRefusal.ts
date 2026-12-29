import { ResponseError } from '@backstage/errors';

/** Whether the backend says that there is nothing to see, or not for this user. */
export const isRefusal = (error: Error) =>
  ResponseError.is(error) && [401, 403, 404].includes(error.statusCode);
