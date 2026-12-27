import { ResponseError } from '@backstage/errors';
import { Alert } from '@backstage/ui';

/** The backend's own message, rather than that a request failed. */
export const messageOf = (error: Error) =>
  ResponseError.is(error) ? error.cause.message : error.message;

/** Why lights could not be shown. */
export function LoadError({ error }: { error: Error }) {
  const status = ResponseError.is(error) ? error.statusCode : undefined;
  if (status === 503) {
    return (
      <Alert
        status="warning"
        icon
        role="status"
        title="The Hue bridge is offline"
        description="The controls come back when it does."
      />
    );
  }
  if (status === 403) {
    return <Alert status="info" icon title="You are not allowed to see this" />;
  }
  if (status === 404) {
    return (
      <Alert
        status="warning"
        icon
        title="Not found on the Hue bridge"
        description="It may have been removed in the Hue app."
      />
    );
  }
  return (
    <Alert
      status="danger"
      icon
      role="alert"
      title="Could not get the state"
      description={messageOf(error)}
    />
  );
}
