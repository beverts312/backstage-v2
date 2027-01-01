import { LoggerService } from '@backstage/backend-plugin-api';
import { ConflictError, ServiceUnavailableError } from '@backstage/errors';

/**
 * Does something with GitHub or a bucket. The log says why it failed, and the caller
 * only that it did. Unless it is a conflict, which the caller can do something about.
 *
 * @param where - Only for the log.
 */
export async function guard<T>(
  logger: LoggerService,
  what: string,
  where: string,
  action: () => Promise<T>,
): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof ConflictError) {
      throw error;
    }
    logger.error(`Could not ${what} ${where}: ${(error as Error).message}`);
    throw new ServiceUnavailableError(`Could not ${what}. Try again later.`);
  }
}
