import { LoggerService } from '@backstage/backend-plugin-api';
import {
  InputError,
  NotFoundError,
  ServiceUnavailableError,
  toError,
} from '@backstage/errors';
import { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import { Client, isGrpcServiceError } from '@temporalio/client';

export type WorkflowService = Client['workflowService'];

const TIMEOUT_MS = 10_000;

/** gRPC status codes. */
const INVALID_ARGUMENT = 3;
const NOT_FOUND = 5;

/** Sends requests to Temporal, with errors that users may see. */
export class TemporalRequests {
  constructor(
    private readonly temporal: TemporalClientService,
    private readonly logger: LoggerService,
  ) {}

  /** Refuses a namespace that is not configured, as `getClient` does. */
  async send<T>(
    namespace: string,
    request: (service: WorkflowService) => Promise<T>,
  ): Promise<T> {
    try {
      const client = await this.temporal.getClient(namespace);
      return await client.withDeadline(Date.now() + TIMEOUT_MS, () =>
        request(client.workflowService),
      );
    } catch (e) {
      const error = toError(e);
      if (error.name === 'InputError') {
        throw error;
      }
      if (isGrpcServiceError(e) && e.code === NOT_FOUND) {
        throw new NotFoundError(`Temporal could not find this: ${e.details}`);
      }
      if (isGrpcServiceError(e) && e.code === INVALID_ARGUMENT) {
        throw new InputError(`Temporal refused the request: ${e.details}`);
      }
      // The error can have internal addresses in it.
      this.logger.warn(`Request to Temporal for '${namespace}' failed`, error);
      throw new ServiceUnavailableError(
        `Temporal is unavailable for namespace '${namespace}'`,
      );
    }
  }
}
