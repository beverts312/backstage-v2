import { ResponseError } from '@backstage/errors';
import { Alert } from '@backstage/ui';

/** The backend's own message, rather than that a request failed. */
export const messageOf = (error: Error) =>
  ResponseError.is(error) ? error.cause.message : error.message;

/**
 * Why something of a device could not be shown.
 *
 * @public
 */
export function DeviceError(props: {
  error: Error;
  /** For when nothing else is known. */
  title?: string;
}) {
  const { error, title = 'Could not get the state' } = props;
  const message = messageOf(error);
  switch (ResponseError.is(error) ? error.statusCode : undefined) {
    case 403:
      return <Alert status="info" icon role="status" title={message} />;
    case 404:
      return (
        <Alert
          status="warning"
          icon
          role="status"
          title="Not connected"
          description={message}
        />
      );
    case 429:
      return (
        <Alert
          status="warning"
          icon
          role="status"
          title="Too many requests"
          description={message}
        />
      );
    case 503:
      return (
        <Alert
          status="warning"
          icon
          role="status"
          title={message}
          description="This page updates when it is back."
        />
      );
    default:
      return (
        <Alert
          status="danger"
          icon
          role="alert"
          title={title}
          description={message}
        />
      );
  }
}
