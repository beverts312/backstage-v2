import { ResponseError } from '@backstage/errors';
import { Alert } from '@backstage/ui';

/** Why something did not work, in the backend's own words. */
export function RingError({ error, title }: { error: Error; title: string }) {
  const isResponse = ResponseError.is(error);
  if (isResponse && error.statusCode === 403) {
    return (
      <Alert
        status="info"
        icon
        role="alert"
        title={error.cause.message || 'You are not allowed to see this'}
      />
    );
  }
  if (isResponse && error.cause.name === 'RingLinkError') {
    return (
      <Alert
        status="warning"
        icon
        role="alert"
        title={error.cause.message}
        description="The Ring page says how."
      />
    );
  }
  return (
    <Alert
      status="danger"
      icon
      role="alert"
      title={title}
      description={isResponse ? error.cause.message : error.message}
    />
  );
}
