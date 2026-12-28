import { ResponseError } from '@backstage/errors';
import { Alert } from '@backstage/ui';

/** Why something from Temporal can't be shown. */
export function LoadError(props: {
  error: Error;
  what: string;
  /** What a 404 means, if that is known. */
  notFound?: string;
}) {
  const { error, what, notFound } = props;
  const response = ResponseError.is(error) ? error : undefined;
  if (notFound && response?.statusCode === 404) {
    return <Alert status="warning" icon role="alert" title={notFound} />;
  }
  switch (response?.statusCode) {
    case 403:
      return (
        <Alert
          status="info"
          icon
          role="status"
          title={`You are not allowed to see ${what}`}
          description="Ask whoever runs Backstage for access to Temporal."
        />
      );
    case 503:
      return (
        <Alert
          status="warning"
          icon
          role="alert"
          title="Temporal can't be reached"
          description="Try again in a while."
        />
      );
    default:
      return (
        <Alert
          status="danger"
          icon
          role="alert"
          title={`Could not get ${what}`}
          // The backend's own message, rather than that a request failed.
          description={response?.cause.message ?? error.message}
        />
      );
  }
}
