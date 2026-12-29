import { LoggerService } from '@backstage/backend-plugin-api';
import { ServiceUnavailableError } from '@backstage/errors';

/** Errors that say what the user can do about it. */
const FOR_USERS = ['ConflictError', 'InputError'];

/**
 * Does something with a service outside Backstage. The log says why it failed, and the
 * caller only that it did, except for what they can do something about.
 */
export async function guard<T>(
  logger: LoggerService,
  what: string,
  action: () => Promise<T>,
  /** Whether they may know that something isn't there, and what. */
  options?: { showNotFound?: boolean },
): Promise<T> {
  try {
    return await action();
  } catch (error) {
    const { name, message } = error as Error;
    if (
      FOR_USERS.includes(name) ||
      (options?.showNotFound && name === 'NotFoundError')
    ) {
      throw error;
    }
    logger.error(`Could not ${what}: ${message}`);
    throw new ServiceUnavailableError(`Could not ${what}. Try again later.`);
  }
}
